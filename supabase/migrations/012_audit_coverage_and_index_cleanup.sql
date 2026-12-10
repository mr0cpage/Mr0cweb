-- Remove redundant indexes while retaining one index for each lookup column.
drop index if exists public.idx_license_devices_device_id;
drop index if exists public.idx_license_devices_license_id;

-- Expand audit coverage to device and license-product/shortlink changes.
drop trigger if exists mroc_audit_license_devices on public.license_devices;
create trigger mroc_audit_license_devices
after insert or update or delete on public.license_devices
for each row execute function public.mroc_audit_row_change();

drop trigger if exists mroc_audit_license_key_products on public.license_key_products;
create trigger mroc_audit_license_key_products
after insert or update or delete on public.license_key_products
for each row execute function public.mroc_audit_row_change();

drop trigger if exists mroc_audit_license_shortlink_jobs on public.license_shortlink_jobs;
create trigger mroc_audit_license_shortlink_jobs
after insert or update or delete on public.license_shortlink_jobs
for each row execute function public.mroc_audit_row_change();

-- Refresh PostgREST's schema cache after the earlier RPC migration.
notify pgrst, 'reload schema';
