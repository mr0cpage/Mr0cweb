-- Public support tickets: one active ticket per IP; closed tickets remain in history.
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  public_token_hash text not null,
  ip_hash text not null,
  requester_name text not null,
  requester_email text not null,
  product_name text not null,
  category text not null default 'other',
  subject text not null,
  status text not null default 'open' check (status in ('open','in_progress','waiting_customer','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index if not exists support_tickets_one_open_per_ip
  on public.support_tickets(ip_hash) where status <> 'closed';
create index if not exists support_tickets_status_updated_idx on public.support_tickets(status,updated_at desc);
create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer','staff')),
  sender_user_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  body text not null check (char_length(body) between 1 and 6000),
  created_at timestamptz not null default now()
);
create index if not exists support_ticket_messages_ticket_idx on public.support_ticket_messages(ticket_id,created_at);
alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
revoke all on public.support_tickets from anon, authenticated;
revoke all on public.support_ticket_messages from anon, authenticated;
