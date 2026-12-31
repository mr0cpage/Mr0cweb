-- Security Center, approval workflow and per-product health monitoring.
alter table public.admin_approval_requests
  add column if not exists requester_role text,
  add column if not exists requester_name text,
  add column if not exists request_note text,
  add column if not exists rejection_reason text,
  add column if not exists review_note text;

create index if not exists admin_approval_requests_requester_idx
  on public.admin_approval_requests(requested_by, created_at desc);
create index if not exists admin_approval_requests_pending_idx
  on public.admin_approval_requests(status, created_at desc);

alter table public.products
  add column if not exists health_check_url text,
  add column if not exists health_status text not null default 'unknown',
  add column if not exists health_checked_at timestamptz,
  add column if not exists health_http_status integer,
  add column if not exists health_last_error text;

alter table public.products drop constraint if exists products_health_status_check;
alter table public.products add constraint products_health_status_check
  check (health_status in ('unknown','healthy','unhealthy'));
alter table public.products drop constraint if exists products_health_url_check;
alter table public.products add constraint products_health_url_check
  check (health_check_url is null or health_check_url ~ '^https://');

create index if not exists security_events_product_health_idx
  on public.security_events(event_type, created_at desc);

alter table public.admin_approval_requests enable row level security;
alter table public.products enable row level security;
revoke all on public.admin_approval_requests from anon, authenticated;
grant all on public.admin_approval_requests to service_role;
notify pgrst, 'reload schema';
