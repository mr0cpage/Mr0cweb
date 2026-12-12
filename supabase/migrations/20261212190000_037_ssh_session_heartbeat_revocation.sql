alter table public.manager_ssh_sessions
  add column if not exists monitor_token_hash text,
  add column if not exists last_heartbeat_at timestamptz;

create unique index if not exists manager_ssh_sessions_monitor_token_hash_uidx
  on public.manager_ssh_sessions (monitor_token_hash)
  where monitor_token_hash is not null;
