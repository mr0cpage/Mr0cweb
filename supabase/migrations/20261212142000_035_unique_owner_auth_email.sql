create unique index if not exists manager_owner_accounts_auth_email_lower_uidx on public.manager_owner_accounts (lower(auth_email)) where auth_email is not null;
