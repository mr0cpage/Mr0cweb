-- Remove redundant indexes flagged by Supabase database advisors.
drop index if exists public.admin_approval_requests_pending_idx;
drop index if exists public.security_events_product_health_idx;
