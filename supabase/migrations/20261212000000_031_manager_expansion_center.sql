-- MR0C 21 Expansion Center: customer records, billing ledger, incidents, flags, experiments and content pages.
create table if not exists public.manager_customers (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(trim(display_name)) between 1 and 160),
  email text,
  external_ref text,
  status text not null default 'active' check (status in ('active','inactive','archived')),
  tags text[] not null default '{}',
  notes text not null default '',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists manager_customers_email_unique
  on public.manager_customers (lower(email)) where email is not null and trim(email) <> '';

create table if not exists public.manager_billing_records (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.manager_customers(id) on delete set null,
  reference text not null,
  description text not null default '',
  amount numeric(14,2) not null check (amount >= 0),
  currency char(3) not null default 'USD',
  status text not null default 'draft' check (status in ('draft','pending','paid','refunded','void')),
  due_at timestamptz,
  paid_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists manager_billing_reference_unique on public.manager_billing_records(reference);

create table if not exists public.manager_incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  description text not null default '',
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','investigating','monitoring','resolved')),
  affected_product_ids text[] not null default '{}',
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.manager_feature_flags (
  id uuid primary key default gen_random_uuid(),
  flag_key text not null unique check (flag_key ~ '^[a-z][a-z0-9._-]{1,79}$'),
  description text not null default '',
  enabled boolean not null default false,
  rollout_percentage smallint not null default 100 check (rollout_percentage between 0 and 100),
  scope jsonb not null default '{}'::jsonb,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.manager_experiments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  hypothesis text not null default '',
  status text not null default 'draft' check (status in ('draft','running','paused','completed')),
  variants jsonb not null default '[{"name":"A"},{"name":"B"}]'::jsonb,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.manager_content_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(trim(title)) between 1 and 180),
  body text not null default '',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.manager_customers enable row level security;
alter table public.manager_billing_records enable row level security;
alter table public.manager_incidents enable row level security;
alter table public.manager_feature_flags enable row level security;
alter table public.manager_experiments enable row level security;
alter table public.manager_content_pages enable row level security;

revoke all on public.manager_customers, public.manager_billing_records, public.manager_incidents,
  public.manager_feature_flags, public.manager_experiments, public.manager_content_pages
  from anon, authenticated;
grant all on public.manager_customers, public.manager_billing_records, public.manager_incidents,
  public.manager_feature_flags, public.manager_experiments, public.manager_content_pages
  to service_role;
