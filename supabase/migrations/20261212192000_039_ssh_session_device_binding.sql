alter table public.manager_ssh_sessions
  add column if not exists device_id_hash text;
alter table public.manager_ssh_login_grants
  add column if not exists device_id_hash text;
create index if not exists manager_ssh_sessions_device_hash_idx
  on public.manager_ssh_sessions (device_id_hash)
  where device_id_hash is not null;
