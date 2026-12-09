-- Run this in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.license_keys (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  product text not null default 'both' check (product in ('both','website','extension')),
  status text not null default 'active' check (status in ('active','revoked')),
  device_limit integer not null default 1 check (device_limit between 1 and 100),
  expires_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- The browser must never read/write license rows directly.
alter table public.license_keys enable row level security;
revoke all on public.license_keys from anon, authenticated;

-- Admin authorization is checked server-side using auth user app_metadata.role.
-- Create the first admin user in Supabase Authentication, then set:
-- Authentication > Users > select user > Edit app metadata:
-- {"role":"admin"}
