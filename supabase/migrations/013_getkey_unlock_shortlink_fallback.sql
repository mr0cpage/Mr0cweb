-- Fix direct Admin-created Link4m shortlinks: their server-created timestamp
-- is the fallback start time when the product GetKey API has not claimed the pool row.
-- If the product API did claim the URL, its claimed_at timestamp takes precedence.
create or replace function public.getkey_key_after_wait(p_public_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key record;
  v_started_at timestamptz;
  v_remaining integer;
  v_expired boolean;
begin
  if p_public_id is null or p_public_id !~ '^[a-f0-9]{16,64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;

  select coalesce(max(g.claimed_at), max(s.created_at))
    into v_started_at
  from public.license_shortlinks s
  left join public.getkey_link_pool g on g.short_url = s.short_url
  where s.public_id = p_public_id;

  if v_started_at is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;

  if v_started_at + interval '60 seconds' > now() then
    v_remaining := greatest(1, ceil(extract(epoch from (v_started_at + interval '60 seconds' - now())))::integer);
    return jsonb_build_object('ok', false, 'code', 'wait', 'remaining_seconds', v_remaining);
  end if;

  select k.key, k.status, k.is_permanent, k.expires_at
    into v_key
  from public.license_shortlinks s
  join public.license_keys k on k.id = s.license_id
  where s.public_id = p_public_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing_key');
  end if;

  v_expired := not v_key.is_permanent
    and v_key.expires_at is not null
    and v_key.expires_at < now();

  return jsonb_build_object(
    'ok', true,
    'key', v_key.key,
    'revoked', v_key.status = 'revoked',
    'expired', v_expired
  );
end;
$$;

revoke all on function public.getkey_key_after_wait(text) from public, anon, authenticated;
grant execute on function public.getkey_key_after_wait(text) to service_role;
