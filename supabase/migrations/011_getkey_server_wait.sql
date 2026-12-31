-- Server-authoritative 60-second Get Key wait.
-- claim_getkey_link records claimed_at with PostgreSQL now(); this migration
-- ensures a one-use Link4m URL is marked claimed across all product rows and
-- exposes a server-only function that releases a key only after 60 seconds.

create or replace function public.claim_getkey_link(p_product_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  picked public.getkey_link_pool%rowtype;
  daily_limit integer;
  claimed_today integer;
  v_claimed_at timestamptz;
begin
  if p_product_id is null or length(trim(p_product_id)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'missing_product');
  end if;

  perform pg_advisory_xact_lock(hashtext(lower(trim(p_product_id))));

  select p.getkey_daily_limit into daily_limit
  from public.products p
  where p.product_id = lower(trim(p_product_id)) and p.is_active = true;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'unknown_product');
  end if;

  if daily_limit is not null then
    select count(*)::integer into claimed_today
    from public.getkey_link_pool g
    where g.product_id = lower(trim(p_product_id))
      and g.claimed_at >= date_trunc('day', now());

    if claimed_today >= daily_limit then
      return jsonb_build_object('ok', false, 'code', 'daily_limit');
    end if;
  end if;

  select g.* into picked
  from public.getkey_link_pool g
  where g.product_id = lower(trim(p_product_id)) and g.claimed_at is null
  order by g.created_at asc
  for update skip locked
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'empty');
  end if;

  v_claimed_at := now();

  -- The same Link4m URL may be present in more than one product pool.
  -- Claim every copy together so it cannot be issued a second time.
  update public.getkey_link_pool
  set claimed_at = v_claimed_at
  where short_url = picked.short_url and claimed_at is null;

  return jsonb_build_object(
    'ok', true,
    'url', picked.short_url,
    'product_id', picked.product_id,
    'started_at', v_claimed_at
  );
end;
$$;

revoke all on function public.claim_getkey_link(text) from public, anon, authenticated;
grant execute on function public.claim_getkey_link(text) to service_role;

create or replace function public.getkey_key_after_wait(p_public_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key record;
  v_claimed_at timestamptz;
  v_remaining integer;
  v_expired boolean;
begin
  if p_public_id is null or p_public_id !~ '^[a-f0-9]{16,64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_attempt');
  end if;

  select max(g.claimed_at) into v_claimed_at
  from public.license_shortlinks s
  join public.getkey_link_pool g on g.short_url = s.short_url
  where s.public_id = p_public_id;

  if v_claimed_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_claimed');
  end if;

  if v_claimed_at + interval '60 seconds' > now() then
    v_remaining := greatest(1, ceil(extract(epoch from (v_claimed_at + interval '60 seconds' - now())))::integer);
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
