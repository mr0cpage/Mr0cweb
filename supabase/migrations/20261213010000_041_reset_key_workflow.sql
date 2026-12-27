-- 041: Reset Key workflow (requests, email templates, delivery log, attempt rate limit).
-- Additive only. No existing table is altered.

create table if not exists public.key_reset_requests (
  id uuid primary key default gen_random_uuid(),
  request_id text not null unique,
  license_id uuid references public.license_keys(id) on delete set null,
  product_id text not null,
  key_masked text not null,
  requester_role text not null check (requester_role in ('user','modder','owner')),
  requester_user_id uuid references auth.users(id) on delete set null,
  requester_name text not null default '',
  requester_email text,
  reason text not null check (char_length(reason) between 10 and 500),
  status text not null default 'pending'
    check (status in ('pending','processing','completed','rejected','failed','expired')),
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null,
  processed_at timestamptz,
  processed_by uuid references auth.users(id) on delete set null,
  rejection_reason text,
  failure_reason text,
  revoked_device_count integer,
  ip_hash text
);

-- One open request per license + product. Enforced by the database, so concurrent submits cannot duplicate.
create unique index if not exists key_reset_one_open_per_license_product
  on public.key_reset_requests (license_id, product_id)
  where status in ('pending','processing');
create index if not exists key_reset_requests_status_idx on public.key_reset_requests (status, requested_at desc);
create index if not exists key_reset_requests_ip_idx on public.key_reset_requests (ip_hash, requested_at desc);

create table if not exists public.reset_email_templates (
  template_key text primary key check (template_key in ('owner','modder','user','admin')),
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.reset_email_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.key_reset_requests(id) on delete set null,
  recipient text not null,
  template_key text not null,
  delivery_status text not null check (delivery_status in ('sent','failed')),
  provider_message_id text,
  error_code text,
  sent_at timestamptz not null default now()
);

create table if not exists public.reset_key_attempts (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists reset_key_attempts_ip_idx on public.reset_key_attempts (ip_hash, created_at desc);

alter table public.key_reset_requests enable row level security;
alter table public.reset_email_templates enable row level security;
alter table public.reset_email_delivery_logs enable row level security;
alter table public.reset_key_attempts enable row level security;

revoke all on public.key_reset_requests from anon, authenticated;
revoke all on public.reset_email_templates from anon, authenticated;
revoke all on public.reset_email_delivery_logs from anon, authenticated;
revoke all on public.reset_key_attempts from anon, authenticated;
grant all on public.key_reset_requests to service_role;
grant all on public.reset_email_templates to service_role;
grant all on public.reset_email_delivery_logs to service_role;
grant all on public.reset_key_attempts to service_role;

-- Rollback (manual):
--   drop table if exists public.reset_email_delivery_logs, public.reset_key_attempts,
--     public.reset_email_templates, public.key_reset_requests;
