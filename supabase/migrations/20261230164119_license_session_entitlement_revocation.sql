-- Ensure session heartbeats follow the same parent-row lock order as revocation triggers.
-- Also revoke sessions when a key loses product entitlement.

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

  -- Read the session without locking first, then lock parent rows in the same
  -- order as their revocation triggers: license -> product -> device -> session.
  select * into v_session
  from public.license_sessions
  where token_hash = p_token_hash;

  if not found then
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
  where product_id = v_session.product_id
  for share;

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

  if not exists (
    select 1 from public.license_key_products
    where license_id = v_session.license_id
      and product_id = v_session.product_id
  ) then
    return jsonb_build_object('valid', false, 'code', 'product_not_entitled', 'message', 'License is no longer entitled for this product.');
  end if;

  select * into v_session
  from public.license_sessions
  where id = v_session.id
  for update;

  if not found or v_session.revoked_at is not null or v_session.expires_at <= v_now then
    return jsonb_build_object('valid', false, 'code', 'session_expired', 'message', 'Session is expired or revoked.');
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

  return jsonb_build_object('valid', true, 'session_expires_at', v_session_expires_at);
end;
$function$;

create or replace function public.mroc_revoke_license_sessions_for_entitlement()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_op = 'DELETE' then
    update public.license_sessions
    set revoked_at = coalesce(revoked_at, now())
    where license_id = old.license_id
      and product_id = old.product_id
      and revoked_at is null;
    return old;
  end if;

  if old.license_id is distinct from new.license_id
     or old.product_id is distinct from new.product_id then
    update public.license_sessions
    set revoked_at = coalesce(revoked_at, now())
    where license_id = old.license_id
      and product_id = old.product_id
      and revoked_at is null;
  end if;
  return new;
end;
$function$;

drop trigger if exists mroc_license_session_entitlement_revoke on public.license_key_products;
create trigger mroc_license_session_entitlement_revoke
after delete or update on public.license_key_products
for each row
execute function public.mroc_revoke_license_sessions_for_entitlement();

revoke all on function public.mroc_touch_license_session(text, text, bigint, integer) from public, anon, authenticated;
revoke all on function public.mroc_revoke_license_sessions_for_entitlement() from public, anon, authenticated;
grant execute on function public.mroc_touch_license_session(text, text, bigint, integer) to service_role;
