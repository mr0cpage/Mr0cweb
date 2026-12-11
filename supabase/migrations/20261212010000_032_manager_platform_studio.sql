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
  status text not null default 'planned' check (status in ('planned','listed','disabled')),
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
  source_table text not null check (source_table in ('products','manager_customers','manager_billing_records','manager_incidents','manager_experiments','manager_content_pages','manager_pricing_plans','manager_product_dependencies','manager_api_schemas','manager_integrations','manager_faq_entries','manager_api_consumers','manager_media_assets')),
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

-- Extend the fixed Database Explorer allowlist for Platform Studio metadata tables.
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
    'manager_experiments','manager_content_pages','manager_pricing_plans',
    'manager_product_dependencies','manager_incident_events',
    'manager_api_schemas','manager_integrations','manager_faq_entries',
    'manager_data_export_profiles','manager_api_consumers'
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

create table if not exists public.manager_media_assets (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 160),
  asset_url text not null check (asset_url ~ '^https://'),
  alt_text text not null default '',
  mime_type text not null default 'image/*',
  category text not null default 'general',
  status text not null default 'active' check (status in ('active','archived')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.manager_media_assets enable row level security;
revoke all on public.manager_media_assets from anon, authenticated;
grant all on public.manager_media_assets to service_role;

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
    'manager_experiments','manager_content_pages','manager_pricing_plans',
    'manager_product_dependencies','manager_incident_events',
    'manager_api_schemas','manager_integrations','manager_faq_entries',
    'manager_data_export_profiles','manager_api_consumers','manager_media_assets'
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
