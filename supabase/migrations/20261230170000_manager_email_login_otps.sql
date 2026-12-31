-- Store one-time 12-character email login codes as hashes only.
create table if not exists public.manager_email_login_otps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_email text not null,
  delivery_email text not null,
  code_hash text not null check (code_hash ~ '^[a-f0-9]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[a-f0-9]{64}$'),
  attempts integer not null default 0 check (attempts between 0 and 5),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists manager_email_login_otps_user_created_idx
  on public.manager_email_login_otps (user_id, created_at desc);
create index if not exists manager_email_login_otps_ip_created_idx
  on public.manager_email_login_otps (ip_hash, created_at desc);
create index if not exists manager_email_login_otps_expiry_idx
  on public.manager_email_login_otps (expires_at)
  where used_at is null;
alter table public.manager_email_login_otps enable row level security;
revoke all on public.manager_email_login_otps from anon, authenticated;
grant all on public.manager_email_login_otps to service_role;
