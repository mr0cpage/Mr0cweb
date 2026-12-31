-- Safe additive hardening migration for Get Key (Link4m) and license validation.
-- Does NOT drop tables, delete data, or change API/RPC signatures.
--
-- Changes:
--   1. start_getkey_link4m: normalize public_id to lowercase and reject revoked/expired keys
--      before resetting link4m_opened_at or redirecting to Link4m.
--   2. getkey_key_after_wait: normalize public_id to lowercase, keep the 60-second server wait
--      measured from link4m_opened_at, and NEVER return the license key value when the key is
--      revoked or expired.
--   3. validate_license_device: keep exact signature and behavior, harden search_path to ''
--      with explicit public.* references.
--
-- Rollback (manual):
--   Re-apply supabase/migrations/20261227190000_getkey_start_timer_on_link4m_open.sql
--   and function validate_license_device from supabase/migrations/002_product_system.sql.

alter table public.license_shortlinks
  add column if not exists link4m_opened_at timestamptz;

create or replace function public.start_getkey_link4m(p_public_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id text := lower(trim(coalesce(p_public_id, '')));
  v_row record;
  v_expired boolean;
begin
  if v_id !~ '^[a-f0-9]{16,64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;

  select s.license_id, s.short_url, k.status, k.is_permanent, k.expires_at
    into v_row
  from public.license_shortlinks s
  join public.license_keys k on k.id = s.license_id
  where lower(s.public_id) = v_id
  limit 1;

  if not found or v_row.short_url is null then
    return jsonb_build_object('ok', false, 'code', 'missing_link');
  end if;

  if v_row.status <> 'active' then
    return jsonb_build_object('ok', false, 'code', 'revoked');
  end if;

  v_expired := not v_row.is_permanent
    and v_row.expires_at is not null
    and v_row.expires_at <= now();

  if v_expired then
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;

  -- Reset wait timer every time the user opens the tracked Link4m route.
  update public.license_shortlinks
    set link4m_opened_at = now()
  where lower(public_id) = v_id;

  return jsonb_build_object('ok', true, 'url', v_row.short_url);
end;
$function$;

create or replace function public.getkey_key_after_wait(p_public_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id text := lower(trim(coalesce(p_public_id, '')));
  v_key record;
  v_started_at timestamptz;
  v_expired boolean;
begin
  if v_id !~ '^[a-f0-9]{16,64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;

  select s.link4m_opened_at into v_started_at
  from public.license_shortlinks s
  where lower(s.public_id) = v_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing_link');
  end if;

  if v_started_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_opened');
  end if;

  if v_started_at + interval '60 seconds' > now() then
    return jsonb_build_object('ok', false, 'code', 'wait');
  end if;

  select k.key, k.status, k.is_permanent, k.expires_at into v_key
  from public.license_shortlinks s
  join public.license_keys k on k.id = s.license_id
  where lower(s.public_id) = v_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing_key');
  end if;

  if v_key.status <> 'active' then
    return jsonb_build_object('ok', false, 'code', 'revoked', 'revoked', true, 'expired', false);
  end if;

  v_expired := not v_key.is_permanent
    and v_key.expires_at is not null
    and v_key.expires_at <= now();

  if v_expired then
    return jsonb_build_object('ok', false, 'code', 'expired', 'revoked', false, 'expired', true);
  end if;

  return jsonb_build_object('ok', true, 'key', v_key.key, 'revoked', false, 'expired', false);
end;
$function$;

create or replace function public.validate_license_device(
  p_key text,
  p_product_id text,
  p_device_id text,
  p_device_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_license public.license_keys%rowtype;
  v_product public.products%rowtype;
  v_device_count integer;
  v_existing_device public.license_devices%rowtype;
  v_now timestamptz := now();
  v_expires timestamptz;
  v_has_product boolean;
begin
  p_key := upper(trim(coalesce(p_key, '')));
  p_product_id := lower(trim(coalesce(p_product_id, '')));
  p_device_id := trim(coalesce(p_device_id, ''));

  if p_key = '' or length(p_key) > 100 then
    return jsonb_build_object('valid', false, 'message', 'Missing or invalid license key', 'code', 'missing_params');
  end if;

  if p_product_id = '' or length(p_product_id) > 64 or p_product_id !~ '^[a-z0-9][a-z0-9_-]{0,63}$' then
    return jsonb_build_object('valid', false, 'message', 'Missing or invalid product_id', 'code', 'missing_params');
  end if;

  if p_device_id = '' or length(p_device_id) > 128 then
    return jsonb_build_object('valid', false, 'message', 'Missing or invalid device_id', 'code', 'missing_params');
  end if;

  select * into v_license
  from public.license_keys
  where key = p_key
  for update;

  if not found then
    return jsonb_build_object('valid', false, 'message', 'License key not found', 'code', 'not_found');
  end if;

  if v_license.status <> 'active' then
    return jsonb_build_object('valid', false, 'message', 'License is revoked or locked', 'code', 'revoked');
  end if;

  select * into v_product
  from public.products
  where product_id = p_product_id;

  if not found then
    return jsonb_build_object('valid', false, 'message', 'Product not found', 'code', 'product_not_found');
  end if;

  if not v_product.is_active then
    return jsonb_build_object('valid', false, 'message', 'Product is disabled', 'code', 'product_disabled');
  end if;

  select exists (
    select 1 from public.license_key_products
    where license_id = v_license.id and product_id = p_product_id
  ) into v_has_product;

  if not v_has_product then
    return jsonb_build_object('valid', false, 'message', 'License is not valid for this product', 'code', 'product_not_entitled');
  end if;

  if v_license.activated_at is null then
    if v_license.is_permanent then
      update public.license_keys
      set activated_at = v_now, expires_at = null
      where id = v_license.id
      returning * into v_license;
    else
      if v_license.duration_seconds is null or v_license.duration_seconds <= 0 then
        return jsonb_build_object('valid', false, 'message', 'License has invalid duration', 'code', 'invalid_duration');
      end if;
      update public.license_keys
      set
        activated_at = v_now,
        expires_at = v_now + (v_license.duration_seconds || ' seconds')::interval
      where id = v_license.id
      returning * into v_license;
    end if;
  end if;

  if not v_license.is_permanent and v_license.expires_at is not null and v_license.expires_at <= v_now then
    return jsonb_build_object(
      'valid', false,
      'message', 'License has expired',
      'code', 'expired',
      'expires_at', v_license.expires_at
    );
  end if;

  select * into v_existing_device
  from public.license_devices
  where license_id = v_license.id and device_id = p_device_id
  for update;

  if found then
    if v_existing_device.revoked then
      return jsonb_build_object(
        'valid', false,
        'message', 'This device has been revoked by the administrator',
        'code', 'device_revoked'
      );
    end if;

    update public.license_devices
    set
      last_seen_at = v_now,
      device_name = coalesce(nullif(trim(p_device_name), ''), device_name)
    where id = v_existing_device.id;
  else
    select count(*) into v_device_count
    from public.license_devices
    where license_id = v_license.id and revoked = false;

    if v_device_count >= v_license.device_limit then
      return jsonb_build_object(
        'valid', false,
        'message', 'Device limit reached',
        'code', 'device_limit',
        'device_limit', v_license.device_limit,
        'devices_used', v_device_count
      );
    end if;

    insert into public.license_devices (license_id, device_id, device_name, first_seen_at, last_seen_at)
    values (
      v_license.id,
      p_device_id,
      nullif(trim(coalesce(p_device_name, '')), ''),
      v_now,
      v_now
    );
  end if;

  v_expires := case when v_license.is_permanent then null else v_license.expires_at end;

  return jsonb_build_object(
    'valid', true,
    'message', 'License valid',
    'expires_at', v_expires,
    'product_id', p_product_id,
    'activated_at', v_license.activated_at,
    'is_permanent', v_license.is_permanent,
    'device_limit', v_license.device_limit
  );
end;
$function$;

revoke all on function public.start_getkey_link4m(text) from public, anon, authenticated;
grant execute on function public.start_getkey_link4m(text) to service_role;

revoke all on function public.getkey_key_after_wait(text) from public, anon, authenticated;
grant execute on function public.getkey_key_after_wait(text) to service_role;

revoke all on function public.validate_license_device(text, text, text, text) from public, anon, authenticated;
grant execute on function public.validate_license_device(text, text, text, text) to service_role;
