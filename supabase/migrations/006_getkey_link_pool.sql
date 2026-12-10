-- GetKey Link4m inventory. Apply once in Supabase SQL Editor.
create table if not exists public.getkey_link_pool (
  id uuid primary key default gen_random_uuid(),
  short_url text not null check (short_url ~ '^https?://'),
  product_id text not null references public.products(product_id) on update cascade on delete cascade,
  claimed_at timestamptz null,
  created_at timestamptz not null default now(),
  created_by uuid null references auth.users(id) on delete set null,
  unique (product_id, short_url)
);
create index if not exists getkey_link_pool_available_idx
  on public.getkey_link_pool(product_id, created_at) where claimed_at is null;
alter table public.getkey_link_pool enable row level security;
-- No client policies. All inventory operations use server-side service role.
create or replace function public.claim_getkey_link(p_product_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  picked public.getkey_link_pool%rowtype;
begin
  if p_product_id is null or length(trim(p_product_id)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'missing_product');
  end if;
  select * into picked
  from public.getkey_link_pool
  where product_id = lower(trim(p_product_id)) and claimed_at is null
  order by created_at asc
  for update skip locked
  limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'empty');
  end if;
  update public.getkey_link_pool
  set claimed_at = now()
  where id = picked.id;
  return jsonb_build_object('ok', true, 'url', picked.short_url, 'product_id', picked.product_id);
end;
$$;
revoke all on function public.claim_getkey_link(text) from public, anon, authenticated;
grant execute on function public.claim_getkey_link(text) to service_role;
