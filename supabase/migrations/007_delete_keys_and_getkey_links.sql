-- Delete License Keys and their corresponding GetKey Link4m inventory rows atomically.
-- Apply once in Supabase SQL Editor after migration 006.
create or replace function public.delete_license_keys_with_getkey_links(p_license_ids uuid[])
returns table(deleted_id uuid)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_license_ids is null or cardinality(p_license_ids) = 0 then
    return;
  end if;

  -- Remove the exact product/link combinations created for these licenses.
  delete from public.getkey_link_pool pool
  using public.license_shortlinks shortlinks,
        public.license_key_products key_products
  where shortlinks.license_id = any(p_license_ids)
    and key_products.license_id = shortlinks.license_id
    and pool.product_id = key_products.product_id
    and pool.short_url = shortlinks.short_url;

  return query
    delete from public.license_keys keys
    where keys.id = any(p_license_ids)
    returning keys.id;
end;
$$;

revoke all on function public.delete_license_keys_with_getkey_links(uuid[]) from public, anon, authenticated;
grant execute on function public.delete_license_keys_with_getkey_links(uuid[]) to service_role;
