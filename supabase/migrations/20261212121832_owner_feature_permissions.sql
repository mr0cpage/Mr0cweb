-- Give subordinate Owner accounts the full standard Modder feature set plus Owner tools.
-- Server Owner-only endpoints continue to require the server SSH role and are not granted here.
update public.manager_owner_accounts
set permissions = (
  select coalesce(jsonb_agg(to_jsonb(permission) order by permission), '[]'::jsonb)
  from (
    select distinct value as permission
    from jsonb_array_elements_text(
      case when jsonb_typeof(coalesce(permissions, '[]'::jsonb)) = 'array'
        then coalesce(permissions, '[]'::jsonb)
        else '[]'::jsonb
      end
      || '["chat.use","chat.moderate","support.manage","news.manage","keys.view","keys.manage","products.view","products.manage","devices.view","devices.manage","getkey.view","getkey.manage","shortlinks.view","shortlinks.manage","customers.view","reports.view","modders.manage"]'::jsonb
    )
  ) as grants
)
where active = true;

alter table public.manager_owner_accounts
  alter column permissions
  set default '["chat.use","chat.moderate","support.manage","news.manage","keys.view","keys.manage","products.view","products.manage","devices.view","devices.manage","getkey.view","getkey.manage","shortlinks.view","shortlinks.manage","customers.view","reports.view","modders.manage"]'::jsonb;
