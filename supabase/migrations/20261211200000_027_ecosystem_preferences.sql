-- Per-account preferences for the MR0C Creative Ecosystem.
create table if not exists public.manager_account_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager_owner','subadmin')),
  preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.manager_account_preferences enable row level security;
revoke all on public.manager_account_preferences from anon, authenticated;
grant all on public.manager_account_preferences to service_role;
create index if not exists manager_account_preferences_updated_idx
  on public.manager_account_preferences(updated_at desc);
