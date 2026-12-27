-- 041: Modder password-recovery requests reviewed by the Server Owner.
-- Additive only. Not yet applied to production when this file was written.

create table if not exists public.account_reset_requests (
  id uuid primary key default gen_random_uuid(),
  request_id text not null unique,
  account_user_id uuid not null references auth.users(id) on delete cascade,
  account_username text not null default '',
  account_email text not null,
  requester_role text not null default 'modder' check (requester_role in ('modder')),
  reason text not null check (char_length(reason) between 10 and 500),
  status text not null default 'pending'
    check (status in ('pending','processing','completed','rejected','failed','expired')),
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null,
  processed_at timestamptz,
  processed_by uuid references auth.users(id) on delete set null,
  rejection_reason text,
  failure_reason text,
  ip_hash text
);

-- At most one open request per account, enforced by the database.
create unique index if not exists account_reset_one_open_per_account
  on public.account_reset_requests (account_user_id)
  where status in ('pending','processing');
create index if not exists account_reset_status_idx on public.account_reset_requests (status, requested_at desc);

create table if not exists public.reset_email_templates (
  template_key text primary key check (template_key in ('owner','modder','user','admin')),
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.reset_email_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.account_reset_requests(id) on delete set null,
  recipient text not null,
  template_key text not null,
  delivery_status text not null check (delivery_status in ('sent','failed')),
  provider_message_id text,
  error_code text,
  sent_at timestamptz not null default now()
);

create table if not exists public.reset_request_attempts (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists reset_request_attempts_ip_idx on public.reset_request_attempts (ip_hash, created_at desc);

alter table public.account_reset_requests enable row level security;
alter table public.reset_email_templates enable row level security;
alter table public.reset_email_delivery_logs enable row level security;
alter table public.reset_request_attempts enable row level security;

revoke all on public.account_reset_requests from anon, authenticated;
revoke all on public.reset_email_templates from anon, authenticated;
revoke all on public.reset_email_delivery_logs from anon, authenticated;
revoke all on public.reset_request_attempts from anon, authenticated;
grant all on public.account_reset_requests to service_role;
grant all on public.reset_email_templates to service_role;
grant all on public.reset_email_delivery_logs to service_role;
grant all on public.reset_request_attempts to service_role;

-- Rollback (manual):
--   drop table if exists public.reset_email_delivery_logs, public.reset_request_attempts,
--     public.reset_email_templates, public.account_reset_requests;
