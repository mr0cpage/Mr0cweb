import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/server";
import { safeProvider, readProviderSecret, getProviderAuth } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ownerGate() {
  const gate = await requireAdmin();
  if (gate.response) return { response: gate.response, db: null as any, userId: null as string | null };
  if (!gate.admin || gate.admin.role !== "owner") {
    return { response: NextResponse.json({ error: "Chỉ CHỦ SERVER được cấu hình MR0C AI." }, { status: 403 }), db: null as any, userId: null };
  }
  return { response: null, db: gate.admin.db, userId: gate.admin.user.id };
}

async function audit(db: any, actorId: string, action: string, entityType: string, entityId?: string, details: Record<string, unknown> = {}) {
  await db.from("ai_audit_logs").insert({ actor_id: actorId, action, entity_type: entityType, entity_id: entityId || null, details });
}

export async function GET() {
  const gate = await ownerGate();
  if (gate.response) return gate.response;
  const db = gate.db;
  const [providers, models, agents, runtime] = await Promise.all([
    db.from("ai_providers").select("*").order("created_at"),
    db.from("ai_models").select("*").order("priority"),
    db.from("ai_agent_configs").select("*").order("category,name"),
    db.from("ai_runtime_config").select("*").eq("singleton", true).maybeSingle(),
  ]);
  const failure = providers.error || models.error || agents.error || runtime.error;
  if (failure) return NextResponse.json({ error: "Không tải được cấu hình AI." }, { status: 500 });
  return NextResponse.json({
    providers: (providers.data || []).map(safeProvider),
    models: models.data || [],
    agents: agents.data || [],
    runtime: runtime.data || null,
  });
}

export async function POST(request: NextRequest) {
  const gate = await ownerGate();
  if (gate.response) return gate.response;
  const db = gate.db;
  const actorId = gate.userId!;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });

  try {
    if (body.action === "provider_save") {
      const providerKey = String(body.provider_key || "").trim().toLowerCase();
      const displayName = String(body.display_name || "").trim().slice(0, 100);
      const providerType = String(body.provider_type || "");
      const baseUrl = String(body.base_url || "").trim();
      const allowed = ["vercel_ai_gateway","openai","gemini","anthropic","openai_compatible","custom","local"];
      if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(providerKey) || !displayName || !allowed.includes(providerType)) {
        return NextResponse.json({ error: "Provider key, tên hoặc loại provider không hợp lệ." }, { status: 400 });
      }
      if (baseUrl) {
        let parsed: URL;
        try { parsed = new URL(baseUrl); } catch { return NextResponse.json({ error: "Endpoint URL không hợp lệ." }, { status: 400 }); }
        if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hostname === "localhost" || parsed.hostname.endsWith(".local")) {
          return NextResponse.json({ error: "Endpoint phải dùng HTTPS công khai; không hỗ trợ localhost/LAN trên Vercel." }, { status: 400 });
        }
      }
      const { data: existing } = await db.from("ai_providers").select("id,secret_id").eq("provider_key", providerKey).maybeSingle();
      let secretId = existing?.secret_id || null;
      const apiKey = typeof body.api_key === "string" ? body.api_key.trim() : "";
      if (apiKey) {
        if (secretId) {
          const { error } = await db.rpc("ai_vault_update_secret", {
            p_secret_id: secretId, p_secret: apiKey, p_name: "mroc-ai-" + providerKey, p_description: "MR0C AI provider credential",
          });
          if (error) throw new Error("Không thể cập nhật credential trong Vault.");
        } else {
          const { data, error } = await db.rpc("ai_vault_create_secret", {
            p_secret: apiKey, p_name: "mroc-ai-" + providerKey, p_description: "MR0C AI provider credential",
          });
          if (error || !data) throw new Error("Không thể lưu credential trong Vault.");
          secretId = data;
        }
      }
      const isDefault = body.is_default === true;
      if (isDefault) await db.from("ai_providers").update({ is_default: false }).neq("provider_key", providerKey);
      const payload = {
        provider_key: providerKey, display_name: displayName, provider_type: providerType,
        base_url: baseUrl || (providerType === "vercel_ai_gateway" ? "https://ai-gateway.vercel.sh/v1" : null),
        secret_id: secretId, secret_label: apiKey ? "Configured" : (existing ? undefined : null),
        enabled: body.enabled === true, is_default: isDefault, updated_at: new Date().toISOString(),
      };
      const { data, error } = await db.from("ai_providers").upsert(payload, { onConflict: "provider_key" }).select("id,provider_key").single();
      if (error) throw new Error("Không lưu được Provider: " + error.message);
      await audit(db, actorId, "provider.save", "provider", data.id, { provider_key: providerKey, enabled: payload.enabled, credential_changed: !!apiKey });
      return NextResponse.json({ ok: true, id: data.id });
    }

    if (body.action === "provider_delete") {
      const id = String(body.id || "");
      const { data: provider } = await db.from("ai_providers").select("id,provider_key,secret_id").eq("id", id).maybeSingle();
      if (!provider) return NextResponse.json({ error: "Provider không tồn tại." }, { status: 404 });
      if (provider.secret_id) await db.rpc("ai_vault_delete_secret", { p_secret_id: provider.secret_id });
      const { error } = await db.from("ai_providers").delete().eq("id", id);
      if (error) throw new Error("Không thể xóa Provider: " + error.message);
      await audit(db, actorId, "provider.delete", "provider", id, { provider_key: provider.provider_key });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "model_save") {
      const providerId = String(body.provider_id || "");
      const modelId = String(body.model_id || "").trim();
      const displayName = String(body.display_name || modelId).trim().slice(0, 120);
      if (!providerId || !modelId || modelId.length > 180) return NextResponse.json({ error: "Provider và Model ID là bắt buộc." }, { status: 400 });
      const { data: provider } = await db.from("ai_providers").select("id").eq("id", providerId).maybeSingle();
      if (!provider) return NextResponse.json({ error: "Provider không tồn tại." }, { status: 404 });
      const isDefault = body.is_default === true;
      if (isDefault) await db.from("ai_models").update({ is_default: false }).eq("is_default", true);
      const payload = {
        provider_id: providerId, model_id: modelId, display_name: displayName,
        context_window: Math.max(1, Math.min(2000000, Number(body.context_window) || 8192)),
        max_output_tokens: Math.max(1, Math.min(1000000, Number(body.max_output_tokens) || 2048)),
        input_token_limit: Math.max(1, Math.min(1000000, Number(body.input_token_limit) || 12000)),
        output_token_limit: Math.max(1, Math.min(1000000, Number(body.output_token_limit) || 2048)),
        temperature: Math.max(0, Math.min(2, Number(body.temperature) || 0)),
        top_p: Math.max(0.001, Math.min(1, Number(body.top_p) || 1)),
        priority: Math.max(0, Math.min(10000, Number(body.priority) || 100)),
        input_cost_per_1m: body.input_cost_per_1m === "" || body.input_cost_per_1m == null ? null : Number(body.input_cost_per_1m),
        output_cost_per_1m: body.output_cost_per_1m === "" || body.output_cost_per_1m == null ? null : Number(body.output_cost_per_1m),
        enabled: body.enabled === true, is_default: isDefault, updated_at: new Date().toISOString(),
      };
      const { data, error } = await db.from("ai_models").upsert(payload, { onConflict: "provider_id,model_id" }).select("id").single();
      if (error) throw new Error("Không lưu được Model: " + error.message);
      await audit(db, actorId, "model.save", "model", data.id, { model_id: modelId, enabled: payload.enabled });
      return NextResponse.json({ ok: true, id: data.id });
    }

    if (body.action === "agent_save") {
      const id = String(body.id || "");
      const allowedRoles = Array.isArray(body.allowed_roles)
        ? body.allowed_roles.filter((r: unknown) => ["user","moderator","admin","owner","super_owner"].includes(String(r)))
        : ["user"];
      const payload: Record<string, unknown> = {
        name: String(body.name || "").trim().slice(0, 100),
        description: String(body.description || "").trim().slice(0, 500),
        system_prompt: String(body.system_prompt || "").slice(0, 12000),
        allowed_roles: allowedRoles,
        enabled: body.enabled === true,
        is_public: body.is_public === true,
        max_output_tokens: Math.max(1, Math.min(1000000, Number(body.max_output_tokens) || 2048)),
        temperature: Math.max(0, Math.min(2, Number(body.temperature) || 0.4)),
        model_id: body.model_id ? String(body.model_id) : null,
        updated_at: new Date().toISOString(),
      };
      if (!payload.name) return NextResponse.json({ error: "Tên Agent không được để trống." }, { status: 400 });
      const { error } = await db.from("ai_agent_configs").update(payload).eq("id", id);
      if (error) throw new Error("Không lưu được Agent: " + error.message);
      await audit(db, actorId, "agent.update", "agent", id, { enabled: payload.enabled, allowed_roles: allowedRoles });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "model_delete") {
      const id = String(body.id || "");
      const { error } = await db.from("ai_models").delete().eq("id", id);
      if (error) throw new Error("Không xóa được Model: " + error.message);
      await audit(db, actorId, "model.delete", "model", id);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "runtime_save") {
      const providerId = body.default_provider_id ? String(body.default_provider_id) : null;
      if (providerId) {
        const { data: p } = await db.from("ai_providers").select("id,enabled").eq("id", providerId).maybeSingle();
        if (!p) return NextResponse.json({ error: "Provider mặc định không tồn tại." }, { status: 400 });
      }
      const payload = {
        singleton: true, ai_enabled: body.ai_enabled === true, default_provider_id: providerId,
        global_input_token_limit: Math.max(1, Math.min(1000000, Number(body.global_input_token_limit) || 12000)),
        global_output_token_limit: Math.max(1, Math.min(1000000, Number(body.global_output_token_limit) || 2048)),
        daily_token_limit: Math.max(0, Number(body.daily_token_limit) || 0),
        monthly_token_limit: Math.max(0, Number(body.monthly_token_limit) || 0),
        daily_budget_usd: Math.max(0, Number(body.daily_budget_usd) || 0),
        monthly_budget_usd: Math.max(0, Number(body.monthly_budget_usd) || 0),
        request_cooldown_seconds: Math.max(0, Math.min(3600, Number(body.request_cooldown_seconds) || 0)),
        max_conversation_context: Math.max(1, Math.min(200, Number(body.max_conversation_context) || 20)),
        updated_by: actorId, updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("ai_runtime_config").upsert(payload, { onConflict: "singleton" });
      if (error) throw new Error("Không lưu được cấu hình runtime: " + error.message);
      await audit(db, actorId, "runtime.update", "runtime", "global", { ai_enabled: payload.ai_enabled, default_provider_id: providerId });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "provider_test") {
      const id = String(body.id || "");
      const { data: provider } = await db.from("ai_providers").select("*").eq("id", id).maybeSingle();
      if (!provider) return NextResponse.json({ error: "Provider không tồn tại." }, { status: 404 });
      const { data: model } = await db.from("ai_models").select("*").eq("provider_id", id).order("priority").limit(1).maybeSingle();
      if (!model) return NextResponse.json({ error: "Hãy thêm Model trước khi kiểm tra Provider." }, { status: 400 });
      const secret = await readProviderSecret(db, provider);
      const auth = getProviderAuth(provider, secret);
      if (!auth) return NextResponse.json({ error: "Chưa có API Key. Hãy nhập credential trong Provider." }, { status: 400 });
      const isAnthropic = provider.provider_type === "anthropic";
      const base = provider.base_url || (isAnthropic ? "https://api.anthropic.com/v1" : provider.provider_type === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai" : "https://api.openai.com/v1");
      const url = isAnthropic ? base.replace(/\/$/, "") + "/messages" : base.replace(/\/$/, "") + "/chat/completions";
      const headers: Record<string,string> = isAnthropic
        ? { "x-api-key": auth, "anthropic-version": "2023-06-01", "content-type": "application/json" }
        : { "authorization": "Bearer " + auth, "content-type": "application/json" };
      const payload = isAnthropic
        ? { model: model.model_id, max_tokens: 24, messages: [{ role: "user", content: "Reply with OK." }] }
        : { model: model.model_id, max_tokens: 24, messages: [{ role: "user", content: "Reply with OK." }] };
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000) });
      const ok = response.ok;
      const detail = ok ? null : (await response.text()).slice(0, 400);
      await db.from("ai_providers").update({ health_status: ok ? "healthy" : "unhealthy", last_tested_at: new Date().toISOString(), last_error: detail }).eq("id", id);
      await audit(db, actorId, "provider.test", "provider", id, { success: ok, status: response.status });
      if (!ok) return NextResponse.json({ error: "Provider kiểm tra thất bại (" + response.status + ").", detail }, { status: 502 });
      return NextResponse.json({ ok: true, status: response.status, model: model.model_id });
    }

    return NextResponse.json({ error: "Action không được hỗ trợ." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lỗi máy chủ.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
