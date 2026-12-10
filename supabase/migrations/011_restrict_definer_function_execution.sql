-- Restrict SECURITY DEFINER functions to the trusted server role.
revoke all on function public.mroc_audit_row_change() from public, anon, authenticated;
grant execute on function public.mroc_audit_row_change() to service_role;
revoke all on function public.validate_license_device(text, text, text, text) from public, anon, authenticated;
grant execute on function public.validate_license_device(text, text, text, text) to service_role;
