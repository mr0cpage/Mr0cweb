-- MR0C SV Key: short-lived, device-bound license sessions.
-- Additive only: existing license validation and license-management tables remain intact.

begin;

create table if not exists public.license_auth_challenges (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  product_id text not null references public.products(product_id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 128),
  challenge_hash text not null unique check (challenge_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists license_auth_challenges_expiry_idx
  on public.license_auth_challenges (expires_at);

create table if not exists public.license_sessions (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.license_keys(id) on delete cascade,
  product_id text not null references public.products(product_id) on delete cascade,
  device_id text not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint license_sessions_device_fk
    foreign key (license_id, device_id)
    references public.license_devices (license_id, device_id)
    on delete cascade
);

create index if not exists license_sessions_license_idx
  on public.license_sessions (license_id, issued_at desc);
create index if not exists license_sessions_device_idx
  on public.license_sessions (device_id, expires_at desc);
create index if not exists license_sessions_active_idx
  on public.license_sessions (expires_at)
  where revoked_at is null;

create table if not exists public.license_session_nonces (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.license_sessions(id) on delete cascade,
  nonce_hash text not null check (nonce_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique (session_id, nonce_hash)
);

create index if not exists license_session_nonces_created_idx
  on public.license_session_nonces (created_at);

alter table public.license_auth_challenges enable row level security;
alter table public.license_sessions enable row level security;
alter table public.license_session_nonces enable row level security;

revoke all on public.license_auth_challenges from anon, authenticated;
revoke all on public.license_sessions from anon, authenticated;
revoke all on public.license_session_nonces from anon, authenticated;

grant all on public.license_auth_challenges to service_role;
grant all on public.license_sessions to service_role;
grant all on public.license_session_nonces to service_role;

create or replace function public.mroc_issue_license_session(
  p_key text,
  p_product_id text,
  p_device_id text,
  p_token_hash text,
  p_ttl_seconds integer default 300
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_license public.license_keys%rowtype;
  v_product public.products%rowtype;
  v_device public.license_devices%rowtype;
  v_now timestamptz := now();
  v_ttl integer := greatest(60, least(coalesce(p_ttl_seconds, 300), 900));
  v_session_expires_at timestamptz;
  v_has_product boolean;
begin
  p_key := upper(trim(coalesce(p_key, '')));
  p_product_id := lower(trim(coalesce(p_product_id, '')));
  p_device_id := trim(coalesce(p_device_id, ''));

  if p_key = '' or p_product_id = '' or p_device_id = ''
     or p_token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('valid', false, 'code', 'missing_params', 'message', 'Invalid session request.');
  end if;

  select * into v_license
  from public.license_keys
  where key = p_key
  for update;

  if not found or v_license.status <> 'active' then
    return jsonb_build_object('valid', false, 'code', 'revoked', 'message', 'License is missing or inactive.');
  end if;

  select * into v_product
  from public.products
  where product_id = p_product_id;

  if not found or not v_product.is_active then
    return jsonb_build_object('valid', false, 'code', 'product_disabled', 'message', 'Product is missing or disabled.');
  end if;

  select exists (
    select 1 from public.license_key_products
    where license_id = v_license.id and product_id = p_product_id
  ) into v_has_product;

  if not v_has_product then
    return jsonb_build_object('valid', false, 'code', 'product_not_entitled', 'message', 'License is not entitled for this product.');
  end if;

  if not v_license.is_permanent
     and (v_license.expires_at is null or v_license.expires_at <= v_now) then
    return jsonb_build_object('valid', false, 'code', 'expired', 'message', 'License has expired.');
  end if;

  select * into v_device
  from public.license_devices
  where license_id = v_license.id and device_id = p_device_id
  for update;

  if not found or v_device.revoked then
    return jsonb_build_object('valid', false, 'code', 'device_revoked', 'message', 'Device is not registered or has been revoked.');
  end if;

  if exists (
    select 1 from public.global_device_bans
    where device_id = p_device_id
  ) then
    return jsonb_build_object('valid', false, 'code', 'device_banned', 'message', 'Thiết bị của bạn đã bị cấm do vi phạm');
  end if;

  v_session_expires_at := v_now + make_interval(secs => v_ttl);
  if not v_license.is_permanent then
    v_session_expires_at := least(v_session_expires_at, v_license.expires_at);
  end if;

  delete from public.license_sessions
  where expires_at <= v_now or revoked_at is not null;

  insert into public.license_sessions (
    license_id, product_id, device_id, token_hash, issued_at,
    expires_at, last_seen_at
  ) values (
    v_license.id, p_product_id, p_device_id, p_token_hash, v_now,
    v_session_expires_at, v_now
  );

  return jsonb_build_object(
    'valid', true,
    'session_expires_at', v_session_expires_at,
    'license_expires_at', case when v_license.is_permanent then null else v_license.expires_at end
  );
end;
$function$;

create or replace function public.mroc_touch_license_session(
  p_token_hash text,
  p_nonce_hash text,
  p_client_timestamp_ms bigint,
  p_ttl_seconds integer default 300
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_session public.license_sessions%rowtype;
  v_license public.license_keys%rowtype;
  v_product public.products%rowtype;
  v_device public.license_devices%rowtype;
  v_now timestamptz := now();
  v_ttl integer := greatest(60, least(coalesce(p_ttl_seconds, 300), 900));
  v_session_expires_at timestamptz;
  v_nonce_id uuid;
begin
  if p_token_hash !~ '^[a-f0-9]{64}$'
     or p_nonce_hash !~ '^[a-f0-9]{64}$'
     or p_client_timestamp_ms is null
     or p_client_timestamp_ms < 0
     or p_client_timestamp_ms > 4102444800000 then
    return jsonb_build_object('valid', false, 'code', 'invalid_request', 'message', 'Invalid heartbeat request.');
  end if;

  if abs(extract(epoch from (to_timestamp(p_client_timestamp_ms::double precision / 1000.0) - v_now))) > 300 then
    return jsonb_build_object('valid', false, 'code', 'clock_skew', 'message', 'Client time is outside the allowed request window.');
  end if;

  select * into v_session
  from public.license_sessions
  where token_hash = p_token_hash
  for update;

  if not found or v_session.revoked_at is not null or v_session.expires_at <= v_now then
    return jsonb_build_object('valid', false, 'code', 'session_expired', 'message', 'Session is expired or revoked.');
  end if;

  select * into v_license
  from public.license_keys
  where id = v_session.license_id
  for update;

  if not found or v_license.status <> 'active' then
    return jsonb_build_object('valid', false, 'code', 'revoked', 'message', 'License is inactive.');
  end if;

  if not v_license.is_permanent
     and (v_license.expires_at is null or v_license.expires_at <= v_now) then
    return jsonb_build_object('valid', false, 'code', 'expired', 'message', 'License has expired.');
  end if;

  select * into v_product
  from public.products
  where product_id = v_session.product_id;

  if not found or not v_product.is_active then
    return jsonb_build_object('valid', false, 'code', 'product_disabled', 'message', 'Product is disabled.');
  end if;

  select * into v_device
  from public.license_devices
  where license_id = v_session.license_id
    and device_id = v_session.device_id
  for update;

  if not found or v_device.revoked then
    return jsonb_build_object('valid', false, 'code', 'device_revoked', 'message', 'Device is revoked.');
  end if;

  if exists (
    select 1 from public.global_device_bans
    where device_id = v_session.device_id
  ) then
    return jsonb_build_object('valid', false, 'code', 'device_banned', 'message', 'Thiết bị của bạn đã bị cấm do vi phạm');
  end if;

  delete from public.license_session_nonces
  where session_id = v_session.id
    and created_at < v_now - interval '10 minutes';

  insert into public.license_session_nonces (session_id, nonce_hash)
  values (v_session.id, p_nonce_hash)
  on conflict (session_id, nonce_hash) do nothing
  returning id into v_nonce_id;

  if v_nonce_id is null then
    return jsonb_build_object('valid', false, 'code', 'replay_detected', 'message', 'Heartbeat nonce has already been used.');
  end if;

  v_session_expires_at := v_now + make_interval(secs => v_ttl);
  if not v_license.is_permanent then
    v_session_expires_at := least(v_session_expires_at, v_license.expires_at);
  end if;

  update public.license_sessions
  set last_seen_at = v_now, expires_at = v_session_expires_at
  where id = v_session.id;

  return jsonb_build_object(
    'valid', true,
    'session_expires_at', v_session_expires_at
  );
end;
$function$;

create or replace function public.mroc_revoke_license_sessions_for_key()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.status is distinct from old.status and new.status <> 'active' then
    update public.license_sessions
    set revoked_at = coalesce(revoked_at, now())
    where license_id = new.id and revoked_at is null;
  end if;
  return new;
end;
$function$;

create or replace function public.mroc_revoke_license_sessions_for_device()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.revoked is true and old.revoked is distinct from new.revoked then
    update public.license_sessions
    set revoked_at = coalesce(revoked_at, now())
    where license_id = new.license_id
      and device_id = new.device_id
      and revoked_at is null;
  end if;
  return new;
end;
$function$;

create or replace function public.mroc_revoke_license_sessions_for_product()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.is_active is false and old.is_active is distinct from new.is_active then
    update public.license_sessions
    set revoked_at = coalesce(revoked_at, now())
    where product_id = new.product_id and revoked_at is null;
  end if;
  return new;
end;
$function$;

drop trigger if exists mroc_license_session_key_revoke on public.license_keys;
create trigger mroc_license_session_key_revoke
after update of status on public.license_keys
for each row
when (new.status is distinct from old.status and new.status <> 'active')
execute function public.mroc_revoke_license_sessions_for_key();

drop trigger if exists mroc_license_session_device_revoke on public.license_devices;
create trigger mroc_license_session_device_revoke
after update of revoked on public.license_devices
for each row
when (new.revoked is true and old.revoked is distinct from new.revoked)
execute function public.mroc_revoke_license_sessions_for_device();

drop trigger if exists mroc_license_session_product_revoke on public.products;
create trigger mroc_license_session_product_revoke
after update of is_active on public.products
for each row
when (new.is_active is false and old.is_active is distinct from new.is_active)
execute function public.mroc_revoke_license_sessions_for_product();

create or replace function public.mroc_revoke_license_sessions_for_global_ban()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.license_sessions
  set revoked_at = coalesce(revoked_at, now())
  where device_id = new.device_id and revoked_at is null;
  return new;
end;
$function$;

drop trigger if exists mroc_license_session_global_ban on public.global_device_bans;
create trigger mroc_license_session_global_ban
after insert on public.global_device_bans
for each row
execute function public.mroc_revoke_license_sessions_for_global_ban();

revoke all on function public.mroc_revoke_license_sessions_for_global_ban() from public, anon, authenticated;

revoke all on function public.mroc_issue_license_session(text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.mroc_touch_license_session(text, text, bigint, integer) from public, anon, authenticated;
revoke all on function public.mroc_revoke_license_sessions_for_key() from public, anon, authenticated;
revoke all on function public.mroc_revoke_license_sessions_for_device() from public, anon, authenticated;
revoke all on function public.mroc_revoke_license_sessions_for_product() from public, anon, authenticated;

grant execute on function public.mroc_issue_license_session(text, text, text, text, integer) to service_role;
grant execute on function public.mroc_touch_license_session(text, text, bigint, integer) to service_role;

commit;
