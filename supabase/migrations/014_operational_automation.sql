-- Operational delivery, scheduler, and API-key rate limiting.
alter table public.webhook_deliveries
  add column if not exists payload jsonb not null default '{}'::jsonb,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists locked_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists last_error text,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists webhook_deliveries_queue_idx
  on public.webhook_deliveries(next_attempt_at, created_at)
  where success = false;

create table if not exists public.api_access_key_usage (
  api_key_id uuid not null references public.api_access_keys(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key(api_key_id, window_start)
);
create index if not exists api_access_key_usage_window_idx on public.api_access_key_usage(window_start);
alter table public.api_access_key_usage enable row level security;
revoke all on public.api_access_key_usage from anon, authenticated;
grant all on public.api_access_key_usage to service_role;

create or replace function public.consume_api_access_key(p_key_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_key public.api_access_keys%rowtype;
  v_window timestamptz := date_trunc('minute', now());
  v_count integer;
begin
  select * into v_key from public.api_access_keys
  where key_hash = p_key_hash and is_active = true
    and (expires_at is null or expires_at > now())
  for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'invalid_key'); end if;

  insert into public.api_access_key_usage(api_key_id, window_start, request_count)
  values(v_key.id, v_window, 1)
  on conflict(api_key_id, window_start)
  do update set request_count = public.api_access_key_usage.request_count + 1
  returning request_count into v_count;

  update public.api_access_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object(
    'ok', v_count <= v_key.rate_limit_per_minute,
    'code', case when v_count <= v_key.rate_limit_per_minute then 'ok' else 'rate_limited' end,
    'api_key_id', v_key.id,
    'name', v_key.name,
    'scopes', to_jsonb(v_key.scopes),
    'rate_limit', v_key.rate_limit_per_minute,
    'remaining', greatest(0, v_key.rate_limit_per_minute - v_count)
  );
end;
$$;
revoke all on function public.consume_api_access_key(text) from public, anon, authenticated;
grant execute on function public.consume_api_access_key(text) to service_role;

create or replace function public.claim_webhook_deliveries(p_limit integer default 20)
returns setof public.webhook_deliveries
language plpgsql security definer set search_path = public as $$
begin
  return query
  with picked as (
    select id from public.webhook_deliveries
    where success = false
      and next_attempt_at is not null
      and next_attempt_at <= now()
      and attempt_count < 5
      and (locked_at is null or locked_at < now() - interval '5 minutes')
    order by next_attempt_at, created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 20), 50))
  )
  update public.webhook_deliveries d
    set locked_at = now(), attempt_count = d.attempt_count + 1, updated_at = now()
  from picked where d.id = picked.id
  returning d.*;
end;
$$;
revoke all on function public.claim_webhook_deliveries(integer) from public, anon, authenticated;
grant execute on function public.claim_webhook_deliveries(integer) to service_role;

create index if not exists scheduled_tasks_due_idx
  on public.scheduled_tasks(next_run_at)
  where is_active = true;
