-- Assign products to individual modder accounts for clear ownership tracking.
alter table public.manager_subaccounts add column if not exists assigned_product_ids text[] not null default '{}';
