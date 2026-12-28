import { NextRequest, NextResponse } from "next/server";
import { createAuthClient, createServiceClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const safeNumber = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};
const roleFor = (user: any) => {
  const role = String(user?.app_metadata?.role || "user");
  if (role === "admin") return "super_owner";
  if (role === "admin_owner") return "owner";
  if (role === "admin_sub") return "moderator";
  return role === "owner" || role === "moderator" || role === "user" ? role : "user";
};
async function userContext() {
  const auth = await createAuthClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) return null;
  return { user, role: roleFor(user), db: createServiceClient() };
}
async function superOwnerGate() {
  const gate = await requireAdmin();
  if (gate.response) return { response: gate.response, admin: null as any };
  return { response: null, admin: gate.admin };
}
async function providerSecret(db: any, provider: any) {
  if (provider?.secret_id) {
    const { data, error } = await db.rpc("ai_vault_read_secret", { p_secret_id: provider.secret_id });
    if (!error && typeof data === "string" && data) return data;
  }
  if (provider?.provider_type === "vercel_ai_gateway") {
    const gatewayKey = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_AI_GATEWAY_API_KEY;
    if (gatewayKey) return gatewayKey;
  }
  throw new Error("Provider chưa có API key. Hãy cấu hình API key trong AI Control Center.");
}
async function providerRequest(provider: any, model: any, apiKey: string, messages: any[], systemPrompt: string, maxTokens: number) {
  const base = String(provider.base_url || "").replace(/\/+$/, "");
  const modelName = String(model.model_id);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    if (provider.provider_type === "vercel_ai_gateway") {
      if (!apiKey) throw new Error("Thiếu AI Gateway API key.");
      const endpoint = (base || "https://ai-gateway.vercel.sh/v1") + "/chat/completions";
      const response = await fetch(endpoint, {
        method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json", authorization: "Bearer " + apiKey },
        body: JSON.stringify({
          model: modelName,
          messages: [{ role: "system", content: systemPrompt }, ...messages.map(m => ({ role: m.role, content: m.content }))],
          max_tokens: maxTokens,
          temperature: Number(model.temperature ?? 0.4)
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload?.error?.message || payload?.message || "Vercel AI Gateway error").slice(0, 400));
      return {
        text: String(payload.choices?.[0]?.message?.content || ""),
        input: Number(payload.usage?.prompt_tokens || 0),
        output: Number(payload.usage?.completion_tokens || 0)
      };
    }
    if (provider.provider_type === "anthropic") {
      const response = await fetch((base || "https://api.anthropic.com/v1") + "/messages", {
        method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: modelName, max_tokens: maxTokens, system: systemPrompt, messages: messages.map(m => ({ role: m.role, content: m.content })) })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload?.error?.message || "Anthropic API error").slice(0, 400));
      const text = Array.isArray(payload.content) ? payload.content.filter((x: any) => x.type === "text").map((x: any) => x.text).join("\n") : "";
      return { text, input: Number(payload.usage?.input_tokens || 0), output: Number(payload.usage?.output_tokens || 0) };
    }
    if (provider.provider_type === "gemini") {
      const root = base || "https://generativelanguage.googleapis.com/v1beta";
      const response = await fetch(root + "/models/" + encodeURIComponent(modelName) + ":generateContent?key=" + encodeURIComponent(apiKey), {
        method: "POST", signal: controller.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: maxTokens }
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload?.error?.message || "Gemini API error").slice(0, 400));
      const text = (payload.candidates?.[0]?.content?.parts || []).map((x: any) => x.text || "").join("");
      return { text, input: Number(payload.usageMetadata?.promptTokenCount || 0), output: Number(payload.usageMetadata?.candidatesTokenCount || 0) };
    }
    const endpoint = (base || "https://api.openai.com/v1") + "/chat/completions";
    const response = await fetch(endpoint, {
      method: "POST", signal: controller.signal,
      headers: { "content-type": "application/json", authorization: "Bearer " + apiKey },
      body: JSON.stringify({ model: modelName, messages: [{ role: "system", content: systemPrompt }, ...messages.map(m => ({ role: m.role, content: m.content }))], max_tokens: maxTokens, temperature: Number(model.temperature ?? 0.4) })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload?.error?.message || "AI provider API error").slice(0, 400));
    return {
      text: String(payload.choices?.[0]?.message?.content || ""),
      input: Number(payload.usage?.prompt_tokens || 0),
      output: Number(payload.usage?.completion_tokens || 0)
    };
  } finally { clearTimeout(timeout); }
}

export async function GET(request: NextRequest) {
  const view = request.nextUrl.searchParams.get("view") || "agents";
  const db = createServiceClient();
  if (view === "admin") {
    const gate = await superOwnerGate();
    if (gate.response) return gate.response;
    const [providers, models, agents, runtime, usage] = await Promise.all([
      db.from("ai_providers").select("id,provider_key,display_name,provider_type,base_url,secret_id,enabled,is_default,health_status,last_tested_at,last_error").order("created_at"),
      db.from("ai_models").select("*").order("priority"),
      db.from("ai_agent_configs").select("*").order("created_at"),
      db.from("ai_runtime_config").select("*").eq("singleton", true).single(),
      db.from("ai_usage_logs").select("input_tokens,output_tokens,estimated_cost_usd,success,created_at").gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(5000)
    ]);
    const error = providers.error || models.error || agents.error || runtime.error || usage.error;
    if (error) return fail("Không tải được cấu hình AI: " + error.message, 500);
    return json({
      providers: (providers.data || []).map((p: any) => ({ ...p, secret_configured: !!p.secret_id, secret_id: undefined })),
      models: models.data || [], agents: agents.data || [], runtime: runtime.data,
      usage: (usage.data || []).reduce((a: any, x: any) => ({ requests: a.requests + 1, tokens: a.tokens + Number(x.input_tokens || 0) + Number(x.output_tokens || 0), cost: a.cost + Number(x.estimated_cost_usd || 0), failed: a.failed + (x.success ? 0 : 1) }), { requests: 0, tokens: 0, cost: 0, failed: 0 })
    });
  }
  const ctx = await userContext();
  if (!ctx) return fail("Vui lòng đăng nhập.", 401);
  if (view === "agents") {
    const [{ data: runtime, error: runtimeError }, { data: agents, error }, { data: model }] = await Promise.all([
      db.from("ai_runtime_config").select("ai_enabled,default_provider_id").eq("singleton", true).single(),
      db.from("ai_agent_configs").select("id,agent_key,name,description,category,avatar,allowed_roles,enabled,is_public").eq("enabled", true).order("created_at"),
      db.from("ai_models").select("id,provider_id,enabled,is_default").eq("enabled", true).eq("is_default", true).order("priority").limit(1).maybeSingle()
    ]);
    if (runtimeError || error) return fail("Không tải được danh sách AI.", 500);
    const providerId = model?.provider_id || runtime?.default_provider_id;
    const { data: provider } = providerId
      ? await db.from("ai_providers").select("enabled,secret_id,provider_type").eq("id", providerId).maybeSingle()
      : { data: null };
    const hasGatewayEnvKey = !!(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_AI_GATEWAY_API_KEY);
    const chatReady = !!(model && provider?.enabled && (provider.secret_id || (provider.provider_type === "vercel_ai_gateway" && hasGatewayEnvKey)));
    return json({
      ai_enabled: !!runtime?.ai_enabled,
      chat_ready: chatReady,
      setup_message: chatReady ? null : "AI Gateway chưa có API key. Chủ Server cần lưu API key trong AI Control Center trước khi chat.",
      agents: (agents || []).filter((a: any) => Array.isArray(a.allowed_roles) && a.allowed_roles.includes(ctx.role))
    });
  }
  if (view === "conversations") {
    const { data, error } = await db.from("ai_conversations").select("id,title,agent_id,created_at,updated_at").eq("user_id", ctx.user.id).order("updated_at", { ascending: false }).limit(50);
    if (error) return fail("Không tải được lịch sử chat.", 500);
    return json({ conversations: data || [] });
  }
  if (view === "messages") {
    const id = request.nextUrl.searchParams.get("conversation_id") || "";
    const { data: conversation } = await db.from("ai_conversations").select("id").eq("id", id).eq("user_id", ctx.user.id).maybeSingle();
    if (!conversation) return fail("Không tìm thấy cuộc trò chuyện.", 404);
    const { data, error } = await db.from("ai_messages").select("id,role,content,input_tokens,output_tokens,created_at").eq("conversation_id", id).eq("user_id", ctx.user.id).order("created_at").limit(200);
    if (error) return fail("Không tải được tin nhắn.", 500);
    return json({ messages: data || [] });
  }
  return fail("View không hợp lệ.");
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const db = createServiceClient();

  if (["save-provider", "save-model", "save-agent", "save-runtime", "test-provider"].includes(action)) {
    const gate = await superOwnerGate();
    if (gate.response) return gate.response;
    const actorId = gate.admin.user.id;
    if (action === "save-provider") {
      const key = String(body.api_key || "").trim();
      const providerKey = String(body.provider_key || "").trim().toLowerCase();
      const providerType = String(body.provider_type || "");
      const validTypes = ["vercel_ai_gateway", "openai", "gemini", "anthropic", "openai_compatible", "custom", "local"];
      if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(providerKey) || !validTypes.includes(providerType)) return fail("Thông tin provider không hợp lệ.");
      const record: any = { provider_key: providerKey, display_name: String(body.display_name || providerKey).trim().slice(0, 100), provider_type: providerType, base_url: String(body.base_url || "").trim().slice(0, 500) || null, enabled: body.enabled === true, updated_at: new Date().toISOString() };
      if (body.is_default === true) {
        await db.from("ai_providers").update({ is_default: false }).neq("provider_key", providerKey);
        record.is_default = true;
      }
      const existing = await db.from("ai_providers").select("id,secret_id").eq("provider_key", providerKey).maybeSingle();
      if (existing.error) return fail(existing.error.message, 500);
      if (key) {
        const name = "mroc-ai-" + providerKey;
        const secretResult = existing.data?.secret_id
          ? await db.rpc("ai_vault_update_secret", { p_secret_id: existing.data.secret_id, p_secret: key, p_name: name, p_description: "MR0C AI provider credential" })
          : await db.rpc("ai_vault_create_secret", { p_secret: key, p_name: name, p_description: "MR0C AI provider credential" });
        if (secretResult.error) return fail("Không lưu được API key vào Supabase Vault: " + secretResult.error.message, 500);
        record.secret_id = existing.data?.secret_id || secretResult.data;
        record.secret_label = name;
        record.health_status = "unknown";
        record.last_error = null;
      }
      record.created_by = actorId;
      const saved = await db.from("ai_providers").upsert(record, { onConflict: "provider_key" }).select("id,provider_key,display_name,provider_type,base_url,enabled,is_default,health_status").single();
      if (saved.error) return fail(saved.error.message, 500);
      await db.from("ai_audit_logs").insert({ actor_id: actorId, action: "provider.saved", entity_type: "provider", entity_id: saved.data.id, details: { provider_key: providerKey, key_rotated: !!key } });
      return json({ provider: saved.data, secret_configured: !!(key || existing.data?.secret_id) });
    }
    if (action === "save-model") {
      const providerId = String(body.provider_id || "");
      const modelId = String(body.model_id || "").trim();
      if (!providerId || !modelId) return fail("Chọn provider và nhập model ID.");
      const record = {
        provider_id: providerId, model_id: modelId.slice(0, 160), display_name: String(body.display_name || modelId).slice(0, 120),
        context_window: safeNumber(body.context_window, 128000, 1, 2000000),
        max_output_tokens: safeNumber(body.max_output_tokens, 4096, 1, 1000000),
        input_token_limit: safeNumber(body.input_token_limit, 12000, 1, 1000000),
        output_token_limit: safeNumber(body.output_token_limit, 4096, 1, 1000000),
        temperature: Math.min(2, Math.max(0, Number(body.temperature ?? 0.4))),
        priority: safeNumber(body.priority, 100, 1, 100000),
        enabled: body.enabled === true, is_default: body.is_default === true,
        input_cost_per_1m: Math.max(0, Number(body.input_cost_per_1m || 0)),
        output_cost_per_1m: Math.max(0, Number(body.output_cost_per_1m || 0)), updated_at: new Date().toISOString()
      };
      if (record.is_default) await db.from("ai_models").update({ is_default: false }).neq("model_id", modelId);
      const saved = await db.from("ai_models").upsert(record, { onConflict: "provider_id,model_id" }).select("*").single();
      if (saved.error) return fail(saved.error.message, 500);
      await db.from("ai_audit_logs").insert({ actor_id: actorId, action: "model.saved", entity_type: "model", entity_id: saved.data.id, details: { model_id: modelId } });
      return json({ model: saved.data });
    }
    if (action === "save-agent") {
      const key = String(body.agent_key || "").trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(key)) return fail("Agent key không hợp lệ.");
      const saved = await db.from("ai_agent_configs").update({
        name: String(body.name || key).slice(0, 120), description: String(body.description || "").slice(0, 500),
        system_prompt: String(body.system_prompt || "").slice(0, 12000), enabled: body.enabled === true,
        allowed_roles: Array.isArray(body.allowed_roles) ? body.allowed_roles.filter((x: any) => ["user","moderator","admin","owner","super_owner"].includes(x)).slice(0, 5) : ["super_owner"],
        max_output_tokens: safeNumber(body.max_output_tokens, 2048, 1, 1000000),
        temperature: Math.min(2, Math.max(0, Number(body.temperature ?? 0.4))),
        model_id: body.model_id || null, updated_at: new Date().toISOString()
      }).eq("agent_key", key).select("*").single();
      if (saved.error) return fail(saved.error.message, 500);
      await db.from("ai_audit_logs").insert({ actor_id: actorId, action: "agent.updated", entity_type: "agent", entity_id: saved.data.id, details: { agent_key: key, enabled: saved.data.enabled } });
      return json({ agent: saved.data });
    }
    if (action === "save-runtime") {
      const values = {
        ai_enabled: body.ai_enabled === true,
        global_input_token_limit: safeNumber(body.global_input_token_limit, 12000, 1, 1000000),
        global_output_token_limit: safeNumber(body.global_output_token_limit, 2048, 1, 1000000),
        daily_token_limit: safeNumber(body.daily_token_limit, 0, 0, 1000000000),
        monthly_token_limit: safeNumber(body.monthly_token_limit, 0, 0, 10000000000),
        daily_budget_usd: Math.max(0, Number(body.daily_budget_usd || 0)),
        monthly_budget_usd: Math.max(0, Number(body.monthly_budget_usd || 0)),
        request_cooldown_seconds: safeNumber(body.request_cooldown_seconds, 3, 0, 3600),
        max_conversation_context: safeNumber(body.max_conversation_context, 20, 1, 200),
        updated_by: actorId, updated_at: new Date().toISOString()
      };
      const saved = await db.from("ai_runtime_config").update(values).eq("singleton", true).select("*").single();
      if (saved.error) return fail(saved.error.message, 500);
      await db.from("ai_audit_logs").insert({ actor_id: actorId, action: "runtime.updated", entity_type: "runtime", details: { ai_enabled: values.ai_enabled } });
      return json({ runtime: saved.data });
    }
    if (action === "test-provider") {
      const providerId = String(body.provider_id || "");
      const { data: provider, error } = await db.from("ai_providers").select("*").eq("id", providerId).maybeSingle();
      if (error || !provider) return fail("Không tìm thấy provider.", 404);
      try {
        const secret = await providerSecret(db, provider);
        const { data: model } = await db.from("ai_models").select("*").eq("provider_id", provider.id).eq("enabled", true).order("priority").limit(1).maybeSingle();
        if (!model) return fail("Hãy tạo và bật ít nhất một model cho provider trước.");
        const result = await providerRequest(provider, model, secret, [{ role: "user", content: "Reply with exactly: MR0C AI connection OK" }], "You are a provider connectivity test. Follow the user's exact instruction.", 32);
        await db.from("ai_providers").update({ health_status: "healthy", last_tested_at: new Date().toISOString(), last_error: null }).eq("id", provider.id);
        return json({ success: true, reply: result.text.slice(0, 200) });
      } catch (error: any) {
        const message = String(error?.message || "Provider test failed").slice(0, 400);
        await db.from("ai_providers").update({ health_status: "unhealthy", last_tested_at: new Date().toISOString(), last_error: message }).eq("id", provider.id);
        return fail(message, 502);
      }
    }
  }

  const ctx = await userContext();
  if (!ctx) return fail("Vui lòng đăng nhập.", 401);
  if (action === "create-conversation") {
    const agentId = String(body.agent_id || "");
    const { data: agent } = await db.from("ai_agent_configs").select("id,agent_key,allowed_roles,enabled").eq("id", agentId).maybeSingle();
    if (!agent?.enabled || !agent.allowed_roles?.includes(ctx.role)) return fail("Agent này chưa được cấp quyền.", 403);
    const { data, error } = await db.from("ai_conversations").insert({ user_id: ctx.user.id, agent_id: agentId, title: "Cuộc trò chuyện mới" }).select("id,title,agent_id,created_at,updated_at").single();
    if (error) return fail(error.message, 500);
    return json({ conversation: data }, 201);
  }
  if (action === "delete-conversation") {
    const id = String(body.conversation_id || "");
    const { error } = await db.from("ai_conversations").delete().eq("id", id).eq("user_id", ctx.user.id);
    if (error) return fail(error.message, 500);
    return json({ success: true });
  }
  if (action !== "chat") return fail("Action không hợp lệ.");
  const message = String(body.message || "").trim();
  if (!message || message.length > 12000) return fail("Tin nhắn phải có từ 1 đến 12.000 ký tự.");
  const agentId = String(body.agent_id || "");
  const { data: runtime, error: runtimeError } = await db.from("ai_runtime_config").select("*").eq("singleton", true).single();
  if (runtimeError || !runtime?.ai_enabled) return fail("MR0C AI hiện đang tắt hoặc chưa được cấu hình.", 503);
  const { data: agent } = await db.from("ai_agent_configs").select("*").eq("id", agentId).maybeSingle();
  if (!agent?.enabled || !Array.isArray(agent.allowed_roles) || !agent.allowed_roles.includes(ctx.role)) return fail("Bạn không có quyền sử dụng Agent này.", 403);
  const conversationId = String(body.conversation_id || "");
  let conversation: any = null;
  if (conversationId) {
    const result = await db.from("ai_conversations").select("id,title,agent_id").eq("id", conversationId).eq("user_id", ctx.user.id).maybeSingle();
    conversation = result.data;
    if (!conversation) return fail("Cuộc trò chuyện không tồn tại.", 404);
    if (conversation.agent_id && conversation.agent_id !== agentId) return fail("Cuộc trò chuyện đang dùng Agent khác.", 409);
  } else {
    const result = await db.from("ai_conversations").insert({ user_id: ctx.user.id, agent_id: agentId, title: message.slice(0, 70) }).select("id,title,agent_id").single();
    if (result.error) return fail(result.error.message, 500);
    conversation = result.data;
  }
  const { data: quota } = await db.from("ai_user_quotas").select("*").eq("user_id", ctx.user.id).maybeSingle();
  if (quota?.is_blocked) return fail("Tài khoản AI của bạn đang bị tạm khóa.", 429);
  if (quota?.last_request_at && Number(quota.cooldown_seconds ?? runtime.request_cooldown_seconds) > 0) {
    const elapsed = (Date.now() - new Date(quota.last_request_at).getTime()) / 1000;
    const cooldown = Number(quota.cooldown_seconds ?? runtime.request_cooldown_seconds);
    if (elapsed < cooldown) return fail("Vui lòng chờ " + Math.ceil(cooldown - elapsed) + " giây trước khi gửi tiếp.", 429);
  }
  const now = new Date();
  const dayStart = new Date(now); dayStart.setHours(0,0,0,0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [daily, monthly] = await Promise.all([
    db.from("ai_usage_logs").select("input_tokens,output_tokens,estimated_cost_usd").gte("created_at", dayStart.toISOString()).limit(5000),
    db.from("ai_usage_logs").select("input_tokens,output_tokens,estimated_cost_usd").gte("created_at", monthStart.toISOString()).limit(20000)
  ]);
  const sum = (rows: any[]) => rows.reduce((a, x) => ({ tokens: a.tokens + Number(x.input_tokens || 0) + Number(x.output_tokens || 0), cost: a.cost + Number(x.estimated_cost_usd || 0) }), { tokens: 0, cost: 0 });
  const dailyTotals = sum(daily.data || []), monthlyTotals = sum(monthly.data || []);
  if ((runtime.daily_token_limit > 0 && dailyTotals.tokens >= runtime.daily_token_limit) || (runtime.monthly_token_limit > 0 && monthlyTotals.tokens >= runtime.monthly_token_limit) || (runtime.daily_budget_usd > 0 && dailyTotals.cost >= runtime.daily_budget_usd) || (runtime.monthly_budget_usd > 0 && monthlyTotals.cost >= runtime.monthly_budget_usd)) return fail("MR0C AI đã chạm giới hạn ngân sách hoặc token toàn hệ thống.", 429);
  const { data: model } = await db.from("ai_models").select("*").eq("enabled", true).eq("id", agent.model_id || "00000000-0000-0000-0000-000000000000").maybeSingle();
  let selectedModel = model;
  if (!selectedModel) {
    const { data } = await db.from("ai_models").select("*").eq("enabled", true).eq("is_default", true).order("priority").limit(1).maybeSingle();
    selectedModel = data;
  }
  if (!selectedModel) return fail("Chưa có model AI nào được bật.", 503);
  const providerId = selectedModel.provider_id || runtime.default_provider_id;
  const { data: provider } = await db.from("ai_providers").select("*").eq("id", providerId).eq("enabled", true).maybeSingle();
  if (!provider) return fail("Provider AI chưa được bật.", 503);
  const inputLimit = Math.min(Number(runtime.global_input_token_limit), Number(selectedModel.input_token_limit || runtime.global_input_token_limit), Number(quota?.daily_token_limit || Number.MAX_SAFE_INTEGER));
  const estimatedInput = Math.ceil((message.length + String(agent.system_prompt || "").length) / 4);
  if (estimatedInput > inputLimit) return fail("Tin nhắn vượt giới hạn đầu vào hiện tại.", 413);
  const { data: history } = await db.from("ai_messages").select("role,content").eq("conversation_id", conversation.id).eq("user_id", ctx.user.id).order("created_at", { ascending: false }).limit(Math.min(40, Number(runtime.max_conversation_context) * 2));
  const messages = [...(history || []).reverse(), { role: "user", content: message }];
  await db.from("ai_user_quotas").upsert({ user_id: ctx.user.id, last_request_at: now.toISOString(), updated_at: now.toISOString() }, { onConflict: "user_id" });
  await db.from("ai_messages").insert({ conversation_id: conversation.id, user_id: ctx.user.id, role: "user", content: message });
  const started = Date.now();
  try {
    const secret = await providerSecret(db, provider);
    const result = await providerRequest(provider, selectedModel, secret, messages, String(agent.system_prompt || "You are MR0C AI, a helpful assistant. Answer in the user's language."), Math.min(Number(agent.max_output_tokens || runtime.global_output_token_limit), Number(runtime.global_output_token_limit), Number(selectedModel.output_token_limit || runtime.global_output_token_limit)));
    if (!result.text.trim()) throw new Error("Provider returned an empty response.");
    const inputTokens = result.input || estimatedInput;
    const outputTokens = result.output || Math.ceil(result.text.length / 4);
    if (quota?.daily_token_limit && inputTokens + outputTokens > Number(quota.daily_token_limit)) throw new Error("Bạn đã vượt hạn mức token cá nhân.");
    const cost = inputTokens * Number(selectedModel.input_cost_per_1m || 0) / 1000000 + outputTokens * Number(selectedModel.output_cost_per_1m || 0) / 1000000;
    const { error: saveError } = await db.from("ai_messages").insert({ conversation_id: conversation.id, user_id: ctx.user.id, role: "assistant", content: result.text, provider_id: provider.id, model_id: selectedModel.id, input_tokens: inputTokens, output_tokens: outputTokens });
    if (saveError) throw saveError;
    await db.from("ai_usage_logs").insert({ user_id: ctx.user.id, user_role: ctx.role, agent_id: agent.id, provider_id: provider.id, model_id: selectedModel.id, input_tokens: inputTokens, output_tokens: outputTokens, estimated_cost_usd: cost, latency_ms: Date.now() - started, success: true });
    await db.from("ai_conversations").update({ updated_at: new Date().toISOString(), title: conversation.title === "Cuộc trò chuyện mới" ? message.slice(0, 70) : conversation.title }).eq("id", conversation.id).eq("user_id", ctx.user.id);
    return json({ conversation_id: conversation.id, reply: result.text, usage: { input_tokens: inputTokens, output_tokens: outputTokens, estimated_cost_usd: cost }, model: selectedModel.display_name });
  } catch (error: any) {
    const messageText = String(error?.message || "AI request failed").slice(0, 500);
    await db.from("ai_usage_logs").insert({ user_id: ctx.user.id, user_role: ctx.role, agent_id: agent.id, provider_id: provider.id, model_id: selectedModel.id, input_tokens: estimatedInput, output_tokens: 0, latency_ms: Date.now() - started, success: false, error_code: messageText.slice(0, 120) });
    return fail(messageText, 502);
  }
}
