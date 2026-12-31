create table if not exists public.manager_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 180),
  content text not null default '',
  kind text not null default 'announcement' check (kind in ('announcement','news','event')),
  status text not null default 'published' check (status in ('draft','published','archived')),
  attachments jsonb not null default '[]'::jsonb,
  is_pinned boolean not null default false,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default 'MR0C Team',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists manager_posts_feed_idx on public.manager_posts(status,is_pinned desc,created_at desc);
alter table public.manager_posts enable row level security;
revoke all on public.manager_posts from anon, authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('manager-posts','manager-posts',true,15728640,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/zip','application/x-zip-compressed'])
on conflict (id) do update set public=true,file_size_limit=15728640;
