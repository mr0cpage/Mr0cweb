alter table public.license_shortlinks
  add column if not exists link4m_opened_at timestamptz;

create or replace function public.getkey_key_after_wait(p_public_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_key record;
  v_started_at timestamptz;
  v_remaining integer;
  v_expired boolean;
begin
  if p_public_id is null or p_public_id !~ '^[a-f0-9]{16,64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;
  select s.link4m_opened_at into v_started_at
  from public.license_shortlinks s where s.public_id = p_public_id limit 1;
  if v_started_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_opened');
  end if;
  if v_started_at + interval '60 seconds' > now() then
    v_remaining := greatest(1, ceil(extract(epoch from (v_started_at + interval '60 seconds' - now())))::integer);
    return jsonb_build_object('ok', false, 'code', 'wait', 'remaining_seconds', v_remaining);
  end if;
  select k.key, k.status, k.is_permanent, k.expires_at into v_key
  from public.license_shortlinks s
  join public.license_keys k on k.id = s.license_id
  where s.public_id = p_public_id limit 1;
  if not found then return jsonb_build_object('ok', false, 'code', 'missing_key'); end if;
  v_expired := not v_key.is_permanent and v_key.expires_at is not null and v_key.expires_at < now();
  return jsonb_build_object('ok', true, 'key', v_key.key, 'revoked', v_key.status = 'revoked', 'expired', v_expired);
end;
$function$;

create or replace function public.start_getkey_link4m(p_public_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_url text;
begin
  if p_public_id is null or p_public_id !~ '^[a-f0-9]{16,64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;
  update public.license_shortlinks set link4m_opened_at = now()
  where public_id = p_public_id returning short_url into v_url;
  if v_url is null then return jsonb_build_object('ok', false, 'code', 'missing_link'); end if;
  return jsonb_build_object('ok', true, 'url', v_url);
end;
$function$;

revoke all on function public.start_getkey_link4m(text) from public, anon, authenticated;
grant execute on function public.start_getkey_link4m(text) to service_role;
revoke all on function public.getkey_key_after_wait(text) from public, anon, authenticated;
grant execute on function public.getkey_key_after_wait(text) to service_role;