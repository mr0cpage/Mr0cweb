alter table public.scheduled_tasks add column if not exists locked_at timestamptz;
create or replace function public.claim_due_scheduled_tasks(p_limit integer default 10)
returns setof public.scheduled_tasks
language plpgsql security definer set search_path = public as $$
begin
  return query
  with picked as (
    select id from public.scheduled_tasks
    where is_active = true and next_run_at is not null and next_run_at <= now()
      and (locked_at is null or locked_at < now() - interval '10 minutes')
    order by next_run_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 25))
  )
  update public.scheduled_tasks t set locked_at = now()
  from picked where t.id = picked.id
  returning t.*;
end;
$$;
revoke all on function public.claim_due_scheduled_tasks(integer) from public, anon, authenticated;
grant execute on function public.claim_due_scheduled_tasks(integer) to service_role;
