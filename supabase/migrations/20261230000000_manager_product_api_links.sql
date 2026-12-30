create table if not exists public.manager_product_api_links (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(product_id) on update cascade on delete cascade,
  token_hash text not null unique,
  token_prefix text not null,
  status text not null default 'active' check (status in ('active','revoked')),
  created_by uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);
create index if not exists manager_product_api_links_product_idx
  on public.manager_product_api_links(product_id);
alter table public.manager_product_api_links enable row level security;
revoke all on public.manager_product_api_links from anon, authenticated;
