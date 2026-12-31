alter table public.manager_device_auth_requests add column if not exists ip_hash text;
create index if not exists manager_device_auth_requests_ip_created_idx on public.manager_device_auth_requests(ip_hash,created_at desc);
