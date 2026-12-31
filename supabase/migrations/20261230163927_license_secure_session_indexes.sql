-- Supporting indexes for the new MR0C license-session foreign keys.
create index if not exists license_auth_challenges_product_idx
  on public.license_auth_challenges (product_id);
create index if not exists license_sessions_product_idx
  on public.license_sessions (product_id);
create index if not exists license_sessions_license_device_idx
  on public.license_sessions (license_id, device_id);
