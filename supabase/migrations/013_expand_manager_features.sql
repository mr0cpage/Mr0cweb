-- MR0C Manager: 23-feature expansion foundation (excluding Support Center and License Presets)
create table if not exists public.security_events (
 id uuid primary key default gen_random_uuid(), event_type text not null, severity text not null default 'info' check (severity in ('info','warning','critical')),
 summary text not null, actor_id uuid, ip_hash text, user_agent text, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists security_events_created_idx on public.security_events(created_at desc);
create index if not exists security_events_type_idx on public.security_events(event_type, created_at desc);
create table if not exists public.product_releases (
 id uuid primary key default gen_random_uuid(), product_id text not null references public.products(product_id) on delete cascade,
 version text not null, title text not null, notes text not null default '', is_latest boolean not null default false,
 min_supported_version text, released_at timestamptz not null default now(), created_by uuid, unique(product_id, version)
);
create index if not exists product_releases_product_date_idx on public.product_releases(product_id, released_at desc);
create table if not exists public.api_access_keys (
 id uuid primary key default gen_random_uuid(), name text not null, key_prefix text not null, key_hash text not null unique,
 scopes text[] not null default '{}', rate_limit_per_minute integer not null default 60 check(rate_limit_per_minute between 1 and 10000),
 is_active boolean not null default true, expires_at timestamptz, last_used_at timestamptz, created_by uuid, created_at timestamptz not null default now(), revoked_at timestamptz
);
create index if not exists api_access_keys_active_idx on public.api_access_keys(is_active, created_at desc);
create table if not exists public.webhook_endpoints (
 id uuid primary key default gen_random_uuid(), name text not null, endpoint_url text not null, signing_secret text not null,
 events text[] not null default '{}', is_active boolean not null default true, created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.webhook_deliveries (
 id uuid primary key default gen_random_uuid(), endpoint_id uuid references public.webhook_endpoints(id) on delete set null,
 event_type text not null, response_status integer, success boolean not null default false, attempt_count integer not null default 1,
 response_excerpt text, created_at timestamptz not null default now()
);
create index if not exists webhook_deliveries_created_idx on public.webhook_deliveries(created_at desc);
create table if not exists public.admin_roles (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique, role_name text not null,
 permissions jsonb not null default '[]'::jsonb, is_active boolean not null default true, created_by uuid, created_at timestamptz not null default now()
);
create table if not exists public.scheduled_tasks (
 id uuid primary key default gen_random_uuid(), name text not null, task_type text not null, schedule text not null,
 timezone text not null default 'Asia/Ho_Chi_Minh', config jsonb not null default '{}'::jsonb, is_active boolean not null default true,
 last_run_at timestamptz, next_run_at timestamptz, last_status text, created_by uuid, created_at timestamptz not null default now()
);
create table if not exists public.license_key_groups (
 id uuid primary key default gen_random_uuid(), name text not null, description text not null default '', color text not null default '#64748b',
 created_by uuid, created_at timestamptz not null default now()
);
create table if not exists public.license_key_group_items (
 group_id uuid not null references public.license_key_groups(id) on delete cascade,
 license_id uuid not null references public.license_keys(id) on delete cascade, created_at timestamptz not null default now(),
 primary key(group_id, license_id)
);
create table if not exists public.product_categories (
 id uuid primary key default gen_random_uuid(), name text not null unique, description text not null default '',
 sort_order integer not null default 0, created_at timestamptz not null default now()
);
alter table public.products add column if not exists category_id uuid references public.product_categories(id) on delete set null;
alter table public.products add column if not exists tags text[] not null default '{}';
create table if not exists public.product_feature_flags (
 id uuid primary key default gen_random_uuid(), product_id text not null references public.products(product_id) on delete cascade,
 flag_key text not null, label text not null, description text not null default '', is_enabled boolean not null default false,
 updated_by uuid, updated_at timestamptz not null default now(), unique(product_id, flag_key)
);
create table if not exists public.mroc_system_settings (
 setting_key text primary key, setting_value jsonb not null default '{}'::jsonb, updated_by uuid, updated_at timestamptz not null default now()
);
create table if not exists public.mroc_changelog (
 id uuid primary key default gen_random_uuid(), version text not null, title text not null, content text not null default '',
 published boolean not null default true, created_by uuid, created_at timestamptz not null default now()
);
create index if not exists mroc_changelog_created_idx on public.mroc_changelog(created_at desc);
create table if not exists public.admin_approval_requests (
 id uuid primary key default gen_random_uuid(), action_type text not null, payload jsonb not null default '{}'::jsonb, summary text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','cancelled')),
 requested_by uuid, reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists admin_approval_requests_status_idx on public.admin_approval_requests(status, created_at desc);
do $$
declare t text;
begin
 foreach t in array array['security_events','product_releases','api_access_keys','webhook_endpoints','webhook_deliveries','admin_roles','scheduled_tasks','license_key_groups','license_key_group_items','product_categories','product_feature_flags','mroc_system_settings','mroc_changelog','admin_approval_requests'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from anon, authenticated', t);
  execute format('grant all on public.%I to service_role', t);
 end loop;
end $$;
