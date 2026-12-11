-- MR0C Full Systems: Multi-Workspace, safe Plugin Marketplace and read-only Database Explorer.
-- Additive migration only: all existing Workspace rows are moved into the preserved default workspace.

create table if not exists public.manager_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  description text not null default '',
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists manager_workspaces_single_default_idx
  on public.manager_workspaces(is_default) where is_default = true;

insert into public.manager_workspaces(name,slug,description,is_default)
values ('MR0C Workspace','default','Không gian mặc định giữ nguyên dữ liệu Workspace hiện tại.',true)
on conflict (slug) do update set is_default = true, is_archived = false;

alter table public.kanban_boards add column if not exists workspace_id uuid;
alter table public.manager_announcements add column if not exists workspace_id uuid;
alter table public.manager_assets add column if not exists workspace_id uuid;
alter table public.checklist_lists add column if not exists workspace_id uuid;
alter table public.checklist_templates add column if not exists workspace_id uuid;

do $$
declare
  default_id uuid;
  v_table_name text;
begin
  select id into default_id from public.manager_workspaces where slug = 'default';
  foreach v_table_name in array array['kanban_boards','manager_announcements','manager_assets','checklist_lists','checklist_templates'] loop
    execute format('update public.%I set workspace_id = $1 where workspace_id is null', v_table_name) using default_id;
    execute format('alter table public.%I alter column workspace_id set not null', v_table_name);
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', v_table_name)::regclass
        and conname = v_table_name || '_workspace_id_fkey'
    ) then
      execute format('alter table public.%I add constraint %I foreign key (workspace_id) references public.manager_workspaces(id) on delete restrict', v_table_name, v_table_name || '_workspace_id_fkey');
    end if;
    execute format('create index if not exists %I on public.%I(workspace_id, created_at desc)', v_table_name || '_workspace_created_idx', v_table_name);
  end loop;
end $$;

create table if not exists public.manager_plugin_installations (
  id uuid primary key default gen_random_uuid(),
  plugin_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  installed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  unique(plugin_id,user_id)
);
create index if not exists manager_plugin_installations_user_idx
  on public.manager_plugin_installations(user_id, installed_at desc);

alter table public.manager_workspaces enable row level security;
alter table public.manager_plugin_installations enable row level security;
revoke all on public.manager_workspaces, public.manager_plugin_installations from anon, authenticated;
grant all on public.manager_workspaces, public.manager_plugin_installations to service_role;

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
    'kanban_boards','manager_announcements','manager_assets','checklist_lists'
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
