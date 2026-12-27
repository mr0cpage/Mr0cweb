-- Serialize Get Key claims across products so a shared Link4m URL
-- cannot be concurrently claimed from two product pools.
create or replace function public.claim_getkey_link(p_product_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare picked public.getkey_link_pool%rowtype; daily_limit integer; claimed_today integer; v_claimed_at timestamptz;
begin
  if p_product_id is null or length(trim(p_product_id)) = 0 then return jsonb_build_object('ok',false,'code','missing_product'); end if;
  -- One global transaction lock closes cross-product races on duplicate URLs.
  perform pg_advisory_xact_lock(hashtext('mroc_getkey_claim_global'));
  perform pg_advisory_xact_lock(hashtext(lower(trim(p_product_id))));
  select p.getkey_daily_limit into daily_limit from public.products p where p.product_id=lower(trim(p_product_id)) and p.is_active=true;
  if not found then return jsonb_build_object('ok',false,'code','unknown_product'); end if;
  if daily_limit is not null then
    select count(*)::integer into claimed_today from public.getkey_link_pool g where g.product_id=lower(trim(p_product_id)) and g.claimed_at>=date_trunc('day',now());
    if claimed_today>=daily_limit then return jsonb_build_object('ok',false,'code','daily_limit'); end if;
  end if;
  select g.* into picked from public.getkey_link_pool g where g.product_id=lower(trim(p_product_id)) and g.claimed_at is null order by g.created_at asc for update skip locked limit 1;
  if not found then return jsonb_build_object('ok',false,'code','empty'); end if;
  v_claimed_at:=now();
  update public.getkey_link_pool set claimed_at=v_claimed_at where short_url=picked.short_url and claimed_at is null;
  return jsonb_build_object('ok',true,'url',picked.short_url,'product_id',picked.product_id,'started_at',v_claimed_at);
end; $$;
revoke all on function public.claim_getkey_link(text) from public, anon, authenticated;
grant execute on function public.claim_getkey_link(text) to service_role;
