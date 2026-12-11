-- MR0C 21 Expansion Center - developer, integration, content and data catalogs.
create table if not exists public.manager_api_schemas (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  version text not null check (char_length(trim(version)) between 1 and 40),
  description text not null default '',
  spec jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','active','archived')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(name, version)
);
create table if not exists public.manager_integrations (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (char_length(trim(provider)) between 1 and 100),
  display_name text not null check (char_length(trim(display_name)) between 1 and 160),
  category text not null default 'other',
  status text not null default 'planned' check (status in ('planned','connected','disabled')),
  scopes text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  notes text not null default '',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.manager_faq_entries (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(trim(question)) between 1 and 500),
  answer text not null default '',
  category text not null default 'general',
  locale text not null default 'vi-VN',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  sort_order integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.manager_data_export_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  source_table text not null check (source_table in ('products','manager_customers','manager_billing_records','manager_incidents','manager_experiments','manager_content_pages','manager_pricing_plans','manager_product_dependencies','manager_api_schemas','manager_integrations','manager_faq_entries','manager_api_consumers')),
  format text not null default 'json' check (format in ('json','csv')),
  columns text[] not null default '{}',
  filters jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.manager_api_consumers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  contact text not null default '',
  description text not null default '',
  product_id text references public.products(product_id) on delete set null,
  status text not null default 'active' check (status in ('active','inactive','archived')),
  notes text not null default '',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.manager_api_schemas enable row level security;
alter table public.manager_integrations enable row level security;
alter table public.manager_faq_entries enable row level security;
alter table public.manager_data_export_profiles enable row level security;
alter table public.manager_api_consumers enable row level security;
revoke all on public.manager_api_schemas, public.manager_integrations, public.manager_faq_entries,
  public.manager_data_export_profiles, public.manager_api_consumers from anon, authenticated;
grant all on public.manager_api_schemas, public.manager_integrations, public.manager_faq_entries,
  public.manager_data_export_profiles, public.manager_api_consumers to service_role;
