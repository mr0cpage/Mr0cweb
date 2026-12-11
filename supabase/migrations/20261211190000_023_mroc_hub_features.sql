-- MR0C Hub: gift codes, referral tracking, and events.
create table if not exists public.mroc_gift_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  product_ids text[] not null default '{}',
  duration_seconds bigint,
  is_permanent boolean not null default false,
  device_limit integer not null default 1 check (device_limit between 1 and 100),
  max_uses integer not null default 1 check (max_uses between 1 and 100000),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (is_permanent or (duration_seconds is not null and duration_seconds > 0))
);
create index if not exists mroc_gift_codes_created_idx on public.mroc_gift_codes(created_at desc);
create table if not exists public.mroc_gift_redemptions (
  id uuid primary key default gen_random_uuid(),
  gift_code_id uuid not null references public.mroc_gift_codes(id) on delete cascade,
  license_id uuid not null references public.license_keys(id) on delete cascade,
  requester_hash text not null,
  redeemed_at timestamptz not null default now(),
  unique(gift_code_id, requester_hash)
);
create index if not exists mroc_gift_redemptions_code_idx on public.mroc_gift_redemptions(gift_code_id, redeemed_at desc);
create table if not exists public.mroc_referral_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null default '',
  is_active boolean not null default true,
  max_uses integer,
  used_count integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create table if not exists public.mroc_referral_events (
  id uuid primary key default gen_random_uuid(),
  referral_code_id uuid not null references public.mroc_referral_codes(id) on delete cascade,
  referred_hash text not null,
  created_at timestamptz not null default now(),
  unique(referral_code_id, referred_hash)
);
create table if not exists public.mroc_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  reward_text text not null default '',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists mroc_events_dates_idx on public.mroc_events(status, starts_at, ends_at);
alter table public.mroc_gift_codes enable row level security;
alter table public.mroc_gift_redemptions enable row level security;
alter table public.mroc_referral_codes enable row level security;
alter table public.mroc_referral_events enable row level security;
alter table public.mroc_events enable row level security;
revoke all on public.mroc_gift_codes, public.mroc_gift_redemptions, public.mroc_referral_codes, public.mroc_referral_events, public.mroc_events from anon, authenticated;
grant all on public.mroc_gift_codes, public.mroc_gift_redemptions, public.mroc_referral_codes, public.mroc_referral_events, public.mroc_events to service_role;

create or replace function public.redeem_mroc_gift_code(p_code text, p_requester_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code public.mroc_gift_codes%rowtype;
  v_license_id uuid;
  v_license_key text;
  v_expiry timestamptz;
  v_product text;
begin
  select * into v_code from public.mroc_gift_codes
    where code = upper(trim(p_code)) and is_active = true
    and (expires_at is null or expires_at > now())
    and used_count < max_uses
    and (is_permanent or duration_seconds > 0)
    for update;
  if not found then return jsonb_build_object('ok',false,'error','Mã không hợp lệ, đã hết lượt hoặc đã hết hạn.'); end if;
  if exists(select 1 from public.mroc_gift_redemptions where gift_code_id=v_code.id and requester_hash=p_requester_hash) then
    return jsonb_build_object('ok',false,'error','Bạn đã đổi mã này rồi.'); end if;
  v_license_key := 'MR0C-' || upper(encode(gen_random_bytes(3),'hex')) || '-' || upper(encode(gen_random_bytes(3),'hex')) || '-' || upper(encode(gen_random_bytes(3),'hex'));
  v_expiry := case when v_code.is_permanent then null else now() + make_interval(secs => v_code.duration_seconds::double precision) end;
  insert into public.license_keys("key",product,status,device_limit,expires_at,created_by,duration_seconds,is_permanent,notes,key_type,key_label)
    values(v_license_key,'both','active',v_code.device_limit,v_expiry,v_code.created_by,v_code.duration_seconds,v_code.is_permanent,'MR0C Gift Code: '||v_code.code,'giveaway','KEYGIVE')
    returning id into v_license_id;
  foreach v_product in array v_code.product_ids loop
    insert into public.license_key_products(license_id,product_id) values(v_license_id,v_product)
    on conflict do nothing;
  end loop;
  insert into public.mroc_gift_redemptions(gift_code_id,license_id,requester_hash)
    values(v_code.id,v_license_id,p_requester_hash);
  update public.mroc_gift_codes set used_count=used_count+1 where id=v_code.id;
  return jsonb_build_object('ok',true,'key',v_license_key,'license_id',v_license_id,'product_ids',to_jsonb(v_code.product_ids),'expires_at',v_expiry);
end;
$$;
revoke all on function public.redeem_mroc_gift_code(text,text) from public, anon, authenticated;
grant execute on function public.redeem_mroc_gift_code(text,text) to service_role;
