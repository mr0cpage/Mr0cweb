
create table if not exists public.manager_ssh_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role text not null check (role in ('server','owner')),
  username text not null,
  public_key text not null,
  fingerprint text not null,
  active boolean not null default true,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (role, user_id, fingerprint)
);
create index if not exists manager_ssh_keys_lookup_idx
  on public.manager_ssh_keys (role, username, fingerprint, active);
alter table public.manager_ssh_keys enable row level security;
revoke all on public.manager_ssh_keys from anon, authenticated;

create table if not exists public.manager_ssh_auth_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role text not null check (role in ('server','owner')),
  username text not null,
  fingerprint text not null,
  public_key text not null,
  challenge text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists manager_ssh_auth_challenges_expiry_idx
  on public.manager_ssh_auth_challenges (expires_at);
alter table public.manager_ssh_auth_challenges enable row level security;
revoke all on public.manager_ssh_auth_challenges from anon, authenticated;

alter table public.manager_ssh_login_grants
  add column if not exists monitor_token_hash text;
create index if not exists manager_ssh_login_grants_monitor_idx
  on public.manager_ssh_login_grants (monitor_token_hash)
  where monitor_token_hash is not null;
