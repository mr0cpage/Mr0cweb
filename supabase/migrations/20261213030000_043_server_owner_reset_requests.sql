-- 043: allow the Server Owner (admin) as a requester for password recovery.
-- Replaces the role check on account_reset_requests. No data is changed.

do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.account_reset_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%requester_role%'
  loop
    execute format('alter table public.account_reset_requests drop constraint %I', c);
  end loop;
end $$;

alter table public.account_reset_requests
  add constraint account_reset_requests_requester_role_check
  check (requester_role in ('modder', 'owner', 'admin'));

-- Rollback (manual):
--   alter table public.account_reset_requests drop constraint account_reset_requests_requester_role_check;
--   alter table public.account_reset_requests add constraint account_reset_requests_requester_role_check check (requester_role in ('modder','owner'));
