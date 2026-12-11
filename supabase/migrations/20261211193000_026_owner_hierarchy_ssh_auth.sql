-- Separate Server Owner SSH identity from subordinate Owner accounts.
create table if not exists public.manager_owner_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name text not null,
  admin_tag text not null default 'OWNER',
  avatar_url text,
  ssh_public_key text not null,
  ssh_fingerprint text not null unique,
  permissions jsonb not null default '["chat.use","modders.manage","products.view"]'::jsonb,
  delegated_permissions jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.manager_owner_accounts alter column permissions set default '["chat.use","modders.manage","products.view"]'::jsonb;
create table if not exists public.manager_ssh_challenges (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('server','owner')),
  user_id uuid references auth.users(id) on delete cascade,
  challenge text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.manager_subaccounts
  add column if not exists owner_id uuid references public.manager_owner_accounts(user_id) on delete set null;
create index if not exists manager_subaccounts_owner_id_idx on public.manager_subaccounts(owner_id);
create index if not exists manager_ssh_challenges_expiry_idx on public.manager_ssh_challenges(expires_at);
alter table public.manager_ssh_challenges add column if not exists ip_hash text;
create index if not exists manager_ssh_challenges_ip_created_idx on public.manager_ssh_challenges(ip_hash, created_at desc);
alter table public.manager_owner_accounts enable row level security;
alter table public.manager_ssh_challenges enable row level security;
revoke all on public.manager_owner_accounts from anon, authenticated;
revoke all on public.manager_ssh_challenges from anon, authenticated;
grant all on public.manager_owner_accounts to service_role;
grant all on public.manager_ssh_challenges to service_role;

create table if not exists public.manager_ssh_login_grants (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('server','owner')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.manager_ssh_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('server','owner')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists manager_ssh_grants_expiry_idx on public.manager_ssh_login_grants(expires_at);
create index if not exists manager_ssh_sessions_user_idx on public.manager_ssh_sessions(user_id, expires_at desc);
alter table public.manager_ssh_login_grants enable row level security;
alter table public.manager_ssh_sessions enable row level security;
revoke all on public.manager_ssh_login_grants from anon, authenticated;
revoke all on public.manager_ssh_sessions from anon, authenticated;
grant all on public.manager_ssh_login_grants to service_role;
grant all on public.manager_ssh_sessions to service_role;
