-- Email OTP + device-bound login replacing SSH-key authentication.
alter table public.manager_owner_accounts add column if not exists auth_email text;
alter table public.manager_owner_accounts alter column ssh_public_key drop not null;
alter table public.manager_owner_accounts alter column ssh_fingerprint drop not null;

create table if not exists public.manager_device_auth_requests (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('server','owner')),
  user_id uuid not null references auth.users(id) on delete cascade,
  username text,
  email text not null,
  device_id_hash text not null,
  device_label text,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists manager_device_auth_requests_email_created_idx on public.manager_device_auth_requests(email, created_at desc);
create index if not exists manager_device_auth_requests_expiry_idx on public.manager_device_auth_requests(expires_at);

create table if not exists public.manager_auth_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('server','owner')),
  device_id_hash text not null unique,
  device_label text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists manager_auth_devices_user_idx on public.manager_auth_devices(user_id, created_at desc);

alter table public.manager_device_auth_requests enable row level security;
alter table public.manager_auth_devices enable row level security;
revoke all on public.manager_device_auth_requests from anon, authenticated;
revoke all on public.manager_auth_devices from anon, authenticated;
grant all on public.manager_device_auth_requests to service_role;
grant all on public.manager_auth_devices to service_role;
