-- MR0C AI Core foundation. Additive only; existing license/auth tables are untouched.
create table if not exists public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  provider_key text not null unique check (provider_key ~ '^[a-z0-9][a-z0-9._-]{1,63}$'),
  display_name text not null,
  provider_type text not null check (provider_type in ('vercel_ai_gateway','openai','gemini','anthropic','openai_compatible','custom','local')),
  base_url text,
  secret_id uuid,
  secret_label text,
  enabled boolean not null default false,
  is_default boolean not null default false,
  health_status text not null default 'unconfigured' check (health_status in ('unconfigured','unknown','healthy','unhealthy')),
  last_tested_at timestamptz,
  last_error text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists ai_providers_one_default_idx on public.ai_providers(is_default) where is_default = true;

create table if not exists public.ai_models (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.ai_providers(id) on delete cascade,
  model_id text not null,
  display_name text not null,
  context_window integer not null default 8192 check (context_window between 1 and 2000000),
  max_output_tokens integer not null default 2048 check (max_output_tokens between 1 and 1000000),
  input_token_limit integer not null default 12000 check (input_token_limit between 1 and 1000000),
  output_token_limit integer not null default 2048 check (output_token_limit between 1 and 1000000),
  temperature numeric(4,3) not null default 0.4 check (temperature between 0 and 2),
  top_p numeric(4,3) not null default 1 check (top_p > 0 and top_p <= 1),
  priority integer not null default 100,
  input_cost_per_1m numeric(14,8),
  output_cost_per_1m numeric(14,8),
  enabled boolean not null default false,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider_id, model_id)
);
create unique index if not exists ai_models_one_default_idx on public.ai_models(is_default) where is_default = true;

create table if not exists public.ai_agent_configs (
  id uuid primary key default gen_random_uuid(),
  agent_key text not null unique check (agent_key ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name text not null,
  description text not null default '',
  category text not null default 'general',
  avatar text not null default 'sparkles',
  system_prompt text not null default '',
  model_id uuid references public.ai_models(id) on delete set null,
  allowed_roles text[] not null default array['user','moderator','admin','owner','super_owner']::text[],
  max_output_tokens integer not null default 2048 check (max_output_tokens between 1 and 1000000),
  temperature numeric(4,3) not null default 0.4 check (temperature between 0 and 2),
  knowledge_scope text not null default 'public' check (knowledge_scope in ('public','internal','owner_only','user_private')),
  enabled boolean not null default false,
  is_public boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_runtime_config (
  singleton boolean primary key default true check (singleton),
  ai_enabled boolean not null default false,
  default_provider_id uuid references public.ai_providers(id) on delete set null,
  global_input_token_limit integer not null default 12000 check (global_input_token_limit between 1 and 1000000),
  global_output_token_limit integer not null default 2048 check (global_output_token_limit between 1 and 1000000),
  daily_token_limit bigint not null default 0 check (daily_token_limit >= 0),
  monthly_token_limit bigint not null default 0 check (monthly_token_limit >= 0),
  daily_budget_usd numeric(14,4) not null default 0 check (daily_budget_usd >= 0),
  monthly_budget_usd numeric(14,4) not null default 0 check (monthly_budget_usd >= 0),
  request_cooldown_seconds integer not null default 3 check (request_cooldown_seconds between 0 and 3600),
  max_conversation_context integer not null default 20 check (max_conversation_context between 1 and 200),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_user_quotas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_token_limit bigint,
  monthly_token_limit bigint,
  cooldown_seconds integer,
  is_blocked boolean not null default false,
  last_request_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_id uuid references public.ai_agent_configs(id) on delete set null,
  title text not null default 'Cuộc trò chuyện mới',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_conversations_user_updated_idx on public.ai_conversations(user_id, updated_at desc);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  provider_id uuid references public.ai_providers(id) on delete set null,
  model_id uuid references public.ai_models(id) on delete set null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_conversation_created_idx on public.ai_messages(conversation_id, created_at);

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  user_role text not null default 'user',
  agent_id uuid references public.ai_agent_configs(id) on delete set null,
  provider_id uuid references public.ai_providers(id) on delete set null,
  model_id uuid references public.ai_models(id) on delete set null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  estimated_cost_usd numeric(14,8) not null default 0,
  latency_ms integer not null default 0,
  success boolean not null default false,
  error_code text,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_logs_created_idx on public.ai_usage_logs(created_at desc);
create index if not exists ai_usage_logs_user_created_idx on public.ai_usage_logs(user_id, created_at desc);

create table if not exists public.ai_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ai_audit_logs_created_idx on public.ai_audit_logs(created_at desc);

do $$
declare t text;
begin
  foreach t in array array['ai_providers','ai_models','ai_agent_configs','ai_runtime_config','ai_user_quotas','ai_conversations','ai_messages','ai_usage_logs','ai_audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create or replace function public.ai_vault_create_secret(p_secret text, p_name text, p_description text default null)
returns uuid language plpgsql security definer
set search_path = pg_catalog, vault, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_secret is null or length(p_secret) < 8 or length(p_secret) > 8192 then
    raise exception 'invalid secret length' using errcode = '22023';
  end if;
  return vault.create_secret(p_secret, p_name, p_description, null);
end;
$$;

create or replace function public.ai_vault_update_secret(p_secret_id uuid, p_secret text, p_name text, p_description text default null)
returns void language plpgsql security definer
set search_path = pg_catalog, vault, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_secret is null or length(p_secret) < 8 or length(p_secret) > 8192 then
    raise exception 'invalid secret length' using errcode = '22023';
  end if;
  perform vault.update_secret(p_secret_id, p_secret, p_name, p_description, null);
end;
$$;

create or replace function public.ai_vault_read_secret(p_secret_id uuid)
returns text language plpgsql security definer
set search_path = pg_catalog, vault, public
as $$
declare v_secret text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where id = p_secret_id;
  return v_secret;
end;
$$;

create or replace function public.ai_vault_delete_secret(p_secret_id uuid)
returns void language plpgsql security definer
set search_path = pg_catalog, vault, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from vault.secrets where id = p_secret_id;
end;
$$;

revoke all on function public.ai_vault_create_secret(text,text,text) from public, anon, authenticated;
revoke all on function public.ai_vault_update_secret(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.ai_vault_read_secret(uuid) from public, anon, authenticated;
revoke all on function public.ai_vault_delete_secret(uuid) from public, anon, authenticated;
grant execute on function public.ai_vault_create_secret(text,text,text) to service_role;
grant execute on function public.ai_vault_update_secret(uuid,text,text,text) to service_role;
grant execute on function public.ai_vault_read_secret(uuid) to service_role;
grant execute on function public.ai_vault_delete_secret(uuid) to service_role;

insert into public.ai_providers(provider_key,display_name,provider_type,base_url,enabled,is_default)
values ('vercel-ai-gateway','Vercel AI Gateway','vercel_ai_gateway','https://ai-gateway.vercel.sh/v1',false,true)
on conflict (provider_key) do nothing;

insert into public.ai_models(provider_id,model_id,display_name,context_window,max_output_tokens,input_token_limit,output_token_limit,temperature,top_p,priority,input_cost_per_1m,output_cost_per_1m,enabled,is_default)
select id,'alibaba/qwen3-coder-next','Qwen3 Coder Next',256000,8192,12000,2048,0.4,1,10,0.5,1.2,false,true
from public.ai_providers where provider_key='vercel-ai-gateway'
on conflict (provider_id,model_id) do nothing;

insert into public.ai_runtime_config(singleton,ai_enabled,default_provider_id)
select true,false,id from public.ai_providers where provider_key='vercel-ai-gateway'
on conflict (singleton) do nothing;

insert into public.ai_agent_configs(agent_key,name,description,category,avatar,system_prompt,allowed_roles,enabled,is_public,knowledge_scope)
values
('assistant','MR0C AI Assistant','Trợ lý AI tổng quát cho hệ thống MR0C.','general','sparkles','Bạn là MR0C AI Assistant. Trả lời bằng tiếng Việt khi người dùng dùng tiếng Việt. Trả lời chính xác, rõ ràng; không khẳng định đã thực hiện thao tác nếu chưa có xác nhận từ hệ thống. Không được vượt quyền người dùng hoặc tự ý thay đổi production.','{user,moderator,admin,owner,super_owner}',false,true,'public'),
('error-explainer','AI Error Explainer','Phân tích lỗi, nguyên nhân và hướng xử lý.','engineering','bug','Bạn là AI Error Explainer của MR0C. Phân tích thông báo lỗi dựa trên dữ liệu được cung cấp; nêu nguyên nhân có thể, mức độ ảnh hưởng và checklist kiểm tra. Không bịa log hoặc kết quả kiểm thử.','{moderator,admin,owner,super_owner}',false,false,'internal'),
('log-analyzer','AI Log Analyzer','Nhóm lỗi và phân tích xu hướng log.','engineering','file-search','Bạn là AI Log Analyzer. Chỉ phân tích log được người dùng có quyền cung cấp. Che dữ liệu nhạy cảm trong câu trả lời và phân biệt rõ quan sát với suy luận.','{admin,owner,super_owner}',false,false,'internal'),
('sql-assistant','AI SQL Assistant','Giải thích SQL, schema và migration.','engineering','database','Bạn là AI SQL Assistant. Ưu tiên truy vấn an toàn, chỉ giải thích và đề xuất mặc định. Không tự chạy lệnh destructive; cảnh báo rõ các thao tác có thể thay đổi dữ liệu.','{admin,owner,super_owner}',false,false,'internal'),
('documentation','AI Documentation Generator','Tạo README, API docs và hướng dẫn.','engineering','book-open','Bạn là AI Documentation Generator. Tạo tài liệu dựa trên nguồn được cung cấp; không bịa endpoint, tham số hay hành vi.','{admin,owner,super_owner}',false,false,'internal'),
('release-notes','AI Release Notes Generator','Tổng hợp commit thành changelog.','engineering','git-branch','Bạn là AI Release Notes Generator. Phân loại Added, Fixed, Changed, Security. Không tự xuất bản; chỉ soạn bản nháp để người có quyền duyệt.','{admin,owner,super_owner}',false,false,'internal'),
('support','AI Support Assistant','Hỗ trợ FAQ và hướng dẫn người dùng.','support','life-buoy','Bạn là AI Support Assistant. Hướng dẫn dựa trên tài liệu được phép truy cập. Không tiết lộ dữ liệu tài khoản khác hoặc nội dung nội bộ.','{user,moderator,admin,owner,super_owner}',false,true,'public'),
('system-diagnosis','AI System Diagnosis','Đọc health metrics và đề xuất khắc phục.','operations','activity','Bạn là AI System Diagnosis. Chỉ phân tích và đề xuất; tuyệt đối không tự thay đổi production, database hoặc cấu hình.','{admin,owner,super_owner}',false,false,'internal'),
('code-assistant','AI Code Assistant','Giải thích, review và đề xuất patch code.','engineering','code','Bạn là AI Code Assistant. Đề xuất thay đổi nhỏ, có giải thích và kiểm thử. Không khẳng định patch đã merge hoặc deploy nếu chưa xác minh.','{admin,owner,super_owner}',false,false,'internal')
on conflict (agent_key) do nothing;
