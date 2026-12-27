-- 040: SSH login exchange becomes single-use and rate limited.
-- Additive only. No existing rows are modified.

alter table public.manager_ssh_login_grants
  add column if not exists exchanged_at timestamptz;

create table if not exists public.manager_ssh_exchange_attempts (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists manager_ssh_exchange_attempts_ip_idx
  on public.manager_ssh_exchange_attempts (ip_hash, created_at desc);

alter table public.manager_ssh_exchange_attempts enable row level security;
revoke all on public.manager_ssh_exchange_attempts from anon, authenticated;
grant all on public.manager_ssh_exchange_attempts to service_role;

-- Rollback (manual):
--   drop table if exists public.manager_ssh_exchange_attempts;
--   alter table public.manager_ssh_login_grants drop column if exists exchanged_at;
