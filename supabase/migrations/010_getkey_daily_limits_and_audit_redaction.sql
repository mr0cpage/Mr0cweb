-- Enforce per-product daily GetKey claim limits atomically.
create or replace function public.claim_getkey_link(p_product_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare picked public.getkey_link_pool%rowtype; daily_limit integer; claimed_today integer;
begin
  if p_product_id is null or length(trim(p_product_id)) = 0 then return jsonb_build_object('ok',false,'code','missing_product'); end if;
  perform pg_advisory_xact_lock(hashtext(lower(trim(p_product_id))));
  select getkey_daily_limit into daily_limit from public.products where product_id=lower(trim(p_product_id)) and is_active=true;
  if not found then return jsonb_build_object('ok',false,'code','unknown_product'); end if;
  if daily_limit is not null then
    select count(*)::integer into claimed_today from public.getkey_link_pool
    where product_id=lower(trim(p_product_id)) and claimed_at>=date_trunc('day',now());
    if claimed_today>=daily_limit then return jsonb_build_object('ok',false,'code','daily_limit'); end if;
  end if;
  select * into picked from public.getkey_link_pool
  where product_id=lower(trim(p_product_id)) and claimed_at is null
  order by created_at asc for update skip locked limit 1;
  if not found then return jsonb_build_object('ok',false,'code','empty'); end if;
  update public.getkey_link_pool set claimed_at=now() where id=picked.id;
  return jsonb_build_object('ok',true,'url',picked.short_url,'product_id',picked.product_id);
end; $$;

-- Redact license values from audit snapshots.
create or replace function public.mroc_audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_entity_id text; v_summary text; v_after jsonb; v_before jsonb;
begin
  v_entity_id:=coalesce(to_jsonb(new)->>'id',to_jsonb(old)->>'id');
  v_summary:=case when tg_op='INSERT' then 'Tạo mới '||tg_table_name when tg_op='UPDATE' then 'Cập nhật '||tg_table_name else 'Xóa '||tg_table_name end;
  v_after:=case when tg_op='DELETE' then null else to_jsonb(new)-'key' end;
  v_before:=case when tg_op='INSERT' then null else to_jsonb(old)-'key' end;
  insert into public.admin_activity_logs(action,entity_type,entity_id,summary,details,actor_id)
  values(lower(tg_op),tg_table_name,v_entity_id,v_summary,jsonb_build_object('after',v_after,'before',v_before),auth.uid());
  return case when tg_op='DELETE' then old else new end;
end; $$;
update public.admin_activity_logs set details=jsonb_set(jsonb_set(details,'{after}',coalesce(details->'after','{}'::jsonb)-'key'),'{before}',coalesce(details->'before','{}'::jsonb)-'key') where details::text like '%"key"%';