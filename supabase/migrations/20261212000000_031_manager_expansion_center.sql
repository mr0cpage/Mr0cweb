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

alter table public.manager_customers add column if not exists contact_preferences jsonb not null default '{"email_updates":false,"product_updates":false}'::jsonb;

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
alter table public.manager_experiments enable row level security;
alter table public.manager_content_pages enable row level security;

revoke all on public.manager_customers, public.manager_billing_records, public.manager_incidents,
  public.manager_experiments, public.manager_content_pages
  from anon, authenticated;
grant all on public.manager_customers, public.manager_billing_records, public.manager_incidents,
  public.manager_experiments, public.manager_content_pages
  to service_role;

-- Extend the fixed, read-only Database Explorer allowlist for the new tables.
create or replace function public.mroc_database_overview()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_table_name text;
  row_count bigint;
  column_list jsonb;
  result_tables jsonb := '[]'::jsonb;
begin
  foreach v_table_name in array array[
    'products','license_keys','license_key_products','license_devices',
    'getkey_link_pool','license_shortlinks','license_key_groups',
    'admin_activity_logs','security_events','admin_approval_requests',
    'support_tickets','scheduled_tasks','webhook_endpoints','webhook_deliveries',
    'manager_workspaces','manager_plugin_installations',
    'kanban_boards','manager_announcements','manager_assets','checklist_lists',
    'manager_customers','manager_billing_records','manager_incidents',
    'manager_experiments','manager_content_pages','manager_pricing_plans','manager_product_dependencies','manager_incident_events'
  ] loop
    execute format('select count(*) from public.%I', v_table_name) into row_count;
    select coalesce(
      jsonb_agg(jsonb_build_object('name',column_name,'type',data_type,'nullable',is_nullable = 'YES') order by ordinal_position),
      '[]'::jsonb
    )
    into column_list
    from information_schema.columns
    where table_schema = 'public' and information_schema.columns.table_name = v_table_name;
    result_tables := result_tables || jsonb_build_array(jsonb_build_object(
      'name',v_table_name,'rows',row_count,'columns',column_list
    ));
  end loop;
  return jsonb_build_object('tables',result_tables,'generated_at',clock_timestamp());
end;
$$;
revoke all on function public.mroc_database_overview() from public, anon, authenticated;
grant execute on function public.mroc_database_overview() to service_role;

-- Additional new management tools: pricing catalog, dependency map and incident timeline.
create table if not exists public.manager_pricing_plans (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(product_id) on delete cascade,
  plan_name text not null check (char_length(trim(plan_name)) between 1 and 120),
  description text not null default '',
  amount numeric(14,2) not null default 0 check (amount >= 0),
  currency char(3) not null default 'VND',
  billing_interval text not null default 'one_time' check (billing_interval in ('one_time','monthly','yearly')),
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_id, plan_name)
);
create table if not exists public.manager_product_dependencies (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(product_id) on delete cascade,
  depends_on_product_id text not null references public.products(product_id) on delete cascade,
  dependency_type text not null default 'required' check (dependency_type in ('required','optional')),
  notes text not null default '',
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (product_id <> depends_on_product_id),
  unique(product_id, depends_on_product_id)
);
create table if not exists public.manager_incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.manager_incidents(id) on delete cascade,
  event_type text not null default 'note' check (event_type in ('created','status_changed','note')),
  message text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.manager_pricing_plans enable row level security;
alter table public.manager_product_dependencies enable row level security;
alter table public.manager_incident_events enable row level security;
revoke all on public.manager_pricing_plans, public.manager_product_dependencies, public.manager_incident_events from anon, authenticated;
grant all on public.manager_pricing_plans, public.manager_product_dependencies, public.manager_incident_events to service_role;
