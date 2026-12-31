-- Separate immediate maintenance toggle from scheduled maintenance.
alter table public.system_maintenance
  add column if not exists manual_enabled boolean not null default false;

-- Preserve the old manual switch state for installations that used enabled
-- without a schedule before this dedicated column existed.
update public.system_maintenance
set manual_enabled = true
where enabled = true and starts_at is null and ends_at is null;

-- Device bans are global by stable device_id, independent of license/product.
create table if not exists public.global_device_bans (
  device_id text primary key check (char_length(device_id) between 1 and 128),
  device_name text,
  reason text not null default 'Thiết bị của bạn đã bị cấm do vi phạm',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists global_device_bans_created_at_idx
  on public.global_device_bans (created_at desc);

alter table public.global_device_bans enable row level security;
revoke all on public.global_device_bans from anon, authenticated;
grant all on public.global_device_bans to service_role;

-- Convert existing per-license revoked devices into global device bans so the
-- new meaning is consistent for devices already revoked by the Admin.
insert into public.global_device_bans (device_id, device_name)
select device_id, max(device_name)
from public.license_devices
where revoked = true and coalesce(trim(device_id), '') <> ''
group by device_id
on conflict (device_id) do nothing;
