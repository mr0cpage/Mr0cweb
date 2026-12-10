-- MR0C Manager feature foundation (14-feature roadmap)
create table if not exists public.admin_activity_logs (
  id bigserial primary key, action text not null, entity_type text not null,
  entity_id text, summary text not null, details jsonb not null default '{}'::jsonb,
  actor_id uuid, created_at timestamptz not null default now()
);
create index if not exists admin_activity_logs_created_at_idx on public.admin_activity_logs(created_at desc);
create index if not exists admin_activity_logs_entity_idx on public.admin_activity_logs(entity_type, entity_id);
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(), title text not null, message text not null,
  kind text not null default 'info' check (kind in ('info','success','warning','error')),
  read_at timestamptz, created_by uuid, created_at timestamptz not null default now()
);
create index if not exists admin_notifications_created_at_idx on public.admin_notifications(created_at desc);
create table if not exists public.admin_dashboard_preferences (
  user_id uuid primary key, layout jsonb not null default '{"widgets":["stats","recent_activity","notifications"]}'::jsonb,
  theme text not null default 'dark' check (theme in ('dark','light','system')),
  updated_at timestamptz not null default now()
);
create table if not exists public.admin_backup_snapshots (
  id uuid primary key default gen_random_uuid(), label text not null, payload jsonb not null,
  created_by uuid, created_at timestamptz not null default now(), restored_at timestamptz
);
create index if not exists admin_backup_snapshots_created_at_idx on public.admin_backup_snapshots(created_at desc);
alter table public.products add column if not exists settings jsonb not null default '{}'::jsonb, add column if not exists getkey_daily_limit integer;
alter table public.products drop constraint if exists products_getkey_daily_limit_check;
alter table public.products add constraint products_getkey_daily_limit_check check (getkey_daily_limit is null or getkey_daily_limit between 1 and 100000);
alter table public.admin_activity_logs enable row level security;
alter table public.admin_notifications enable row level security;
alter table public.admin_dashboard_preferences enable row level security;
alter table public.admin_backup_snapshots enable row level security;
revoke all on public.admin_activity_logs from anon, authenticated;
revoke all on public.admin_notifications from anon, authenticated;
revoke all on public.admin_dashboard_preferences from anon, authenticated;
revoke all on public.admin_backup_snapshots from anon, authenticated;
grant all on public.admin_activity_logs to service_role;
grant all on public.admin_notifications to service_role;
grant all on public.admin_dashboard_preferences to service_role;
grant all on public.admin_backup_snapshots to service_role;
grant usage, select on sequence public.admin_activity_logs_id_seq to service_role;
create or replace function public.mroc_audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_entity_id text; v_summary text;
begin
 v_entity_id := coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id');
 v_summary := case when tg_op='INSERT' then 'Tạo mới '||tg_table_name when tg_op='UPDATE' then 'Cập nhật '||tg_table_name else 'Xóa '||tg_table_name end;
 insert into public.admin_activity_logs(action,entity_type,entity_id,summary,details,actor_id)
 values(lower(tg_op),tg_table_name,v_entity_id,v_summary,
 jsonb_build_object('after',case when tg_op='DELETE' then null else to_jsonb(new) end,'before',case when tg_op='INSERT' then null else to_jsonb(old) end),auth.uid());
 return case when tg_op='DELETE' then old else new end;
end; $$;
drop trigger if exists mroc_audit_license_keys on public.license_keys;
create trigger mroc_audit_license_keys after insert or update or delete on public.license_keys for each row execute function public.mroc_audit_row_change();
drop trigger if exists mroc_audit_products on public.products;
create trigger mroc_audit_products after insert or update or delete on public.products for each row execute function public.mroc_audit_row_change();
drop trigger if exists mroc_audit_getkey_link_pool on public.getkey_link_pool;
create trigger mroc_audit_getkey_link_pool after insert or update or delete on public.getkey_link_pool for each row execute function public.mroc_audit_row_change();