import { NextRequest, NextResponse } from "next/server";
import { getAiActor, readProviderSecret, getProviderAuth, estimateCost } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ChatMsg = { role: "user" | "assistant"; content: string };
const encoder = new TextEncoder();

function sse(event: string, data: unknown) {
  return encoder.encode("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
}

export async function POST(request: NextRequest) {
  const { actor, response } = await getAiActor();
  if (response) return response;
  const db = actor!.db;
  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const agentKey = typeof body?.agent_key === "string" ? body.agent_key : "assistant";
  if (!message || message.length > 12000) return NextResponse.json({ error: "Tin nhắn phải có từ 1 đến 12.000 ký tự." }, { status: 400 });

  const { data: runtimeConfig } = await db.from("ai_runtime_config").select("*").eq("singleton", true).maybeSingle();
  if (!runtimeConfig?.ai_enabled) return NextResponse.json({ error: "MR0C AI hiện đang tắt hoặc chưa được CHỦ SERVER kích hoạt." }, { status: 503 });

  const { data: agent } = await db.from("ai_agent_configs").select("*").eq("agent_key", agentKey).eq("enabled", true).maybeSingle();
  if (!agent || !Array.isArray(agent.allowed_roles) || !agent.allowed_roles.includes(actor!.role)) {
    return NextResponse.json({ error: "AI Agent không tồn tại, đang tắt hoặc bạn không có quyền sử dụng." }, { status: 403 });
  }

  const { data: quota } = await db.from("ai_user_quotas").select("*").eq("user_id", actor!.userId).maybeSingle();
  if (quota?.is_blocked) return NextResponse.json({ error: "Tài khoản AI của bạn đang bị tạm khóa." }, { status: 429 });
  const cooldown = Number(quota?.cooldown_seconds ?? runtimeConfig.request_cooldown_seconds ?? 0);
  if (quota?.last_request_at && cooldown > 0) {
    const remaining = cooldown * 1000 - (Date.now() - new Date(quota.last_request_at).getTime());
    if (remaining > 0) return NextResponse.json({ error: "Vui lòng chờ " + Math.ceil(remaining / 1000) + " giây trước yêu cầu tiếp theo." }, { status: 429 });
  }

  const monthStart = new Date();
  monthStart.setUTCDate(1); monthStart.setUTCHours(0,0,0,0);
  const dayStart = new Date(); dayStart.setUTCHours(0,0,0,0);
  const [userUsageResult, globalUsageResult] = await Promise.all([
    db.from("ai_usage_logs").select("input_tokens,output_tokens,estimated_cost_usd,created_at").eq("user_id", actor!.userId).gte("created_at", monthStart.toISOString()).limit(2000),
    db.from("ai_usage_logs").select("input_tokens,output_tokens,estimated_cost_usd,created_at").gte("created_at", monthStart.toISOString()).limit(10000),
  ]);
  const userUsage = userUsageResult.data || [];
  const globalUsage = globalUsageResult.data || [];
  const userDaily = userUsage.filter((x: any) => new Date(x.created_at).getTime() >= dayStart.getTime());
  const globalDaily = globalUsage.filter((x: any) => new Date(x.created_at).getTime() >= dayStart.getTime());
  const sumTokens = (rows: any[]) => rows.reduce((sum, row) => sum + Number(row.input_tokens || 0) + Number(row.output_tokens || 0), 0);
  const sumCost = (rows: any[]) => rows.reduce((sum, row) => sum + Number(row.estimated_cost_usd || 0), 0);
  const userDailyLimit = Number(quota?.daily_token_limit || 0);
  const userMonthlyLimit = Number(quota?.monthly_token_limit || 0);
  if ((userDailyLimit > 0 && sumTokens(userDaily) >= userDailyLimit) || (userMonthlyLimit > 0 && sumTokens(userUsage) >= userMonthlyLimit)) {
    return NextResponse.json({ error: "Bạn đã đạt giới hạn token cá nhân trong kỳ hiện tại." }, { status: 429 });
  }
  if ((Number(runtimeConfig.daily_token_limit || 0) > 0 && sumTokens(globalDaily) >= Number(runtimeConfig.daily_token_limit)) ||
      (Number(runtimeConfig.monthly_token_limit || 0) > 0 && sumTokens(globalUsage) >= Number(runtimeConfig.monthly_token_limit))) {
    return NextResponse.json({ error: "Giới hạn token toàn hệ thống đã đạt mức do CHỦ SERVER thiết lập." }, { status: 429 });
  }
  if ((Number(runtimeConfig.daily_budget_usd || 0) > 0 && sumCost(globalDaily) >= Number(runtimeConfig.daily_budget_usd)) ||
      (Number(runtimeConfig.monthly_budget_usd || 0) > 0 && sumCost(globalUsage) >= Number(runtimeConfig.monthly_budget_usd))) {
    return NextResponse.json({ error: "Ngân sách AI đã đạt giới hạn do CHỦ SERVER thiết lập." }, { status: 429 });
  }

  let conversationId = typeof body?.conversation_id === "string" ? body.conversation_id : "";
  if (conversationId) {
    const { data: existing } = await db.from("ai_conversations").select("id").eq("id", conversationId).eq("user_id", actor!.userId).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Không tìm thấy hội thoại hoặc bạn không có quyền truy cập." }, { status: 404 });
  } else {
    const { data: created, error } = await db.from("ai_conversations").insert({
      user_id: actor!.userId, agent_id: agent.id, title: message.slice(0, 72) || "Cuộc trò chuyện mới",
    }).select("id").single();
    if (error || !created) return NextResponse.json({ error: "Không tạo được hội thoại." }, { status: 500 });
    conversationId = created.id;
  }

  const { data: history } = await db.from("ai_messages").select("role,content").eq("conversation_id", conversationId)
    .eq("user_id", actor!.userId).order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(200, Number(runtimeConfig.max_conversation_context || 20))));
  const messages: ChatMsg[] = (history || []).reverse().map((m: any) => ({ role: m.role, content: m.content }));
  messages.push({ role: "user", content: message });

  const { error: userMessageError } = await db.from("ai_messages").insert({
    conversation_id: conversationId, user_id: actor!.userId, role: "user", content: message,
  });
  if (userMessageError) return NextResponse.json({ error: "Không lưu được tin nhắn." }, { status: 500 });
  await db.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId).eq("user_id", actor!.userId);
  await db.from("ai_user_quotas").upsert({ user_id: actor!.userId, last_request_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "user_id" });

  let modelQuery = db.from("ai_models").select("*");
  if (agent.model_id) modelQuery = modelQuery.eq("id", agent.model_id);
  else if (runtimeConfig.default_provider_id) modelQuery = modelQuery.eq("provider_id", runtimeConfig.default_provider_id).eq("is_default", true);
  else modelQuery = modelQuery.eq("is_default", true);
  const { data: model } = await modelQuery.eq("enabled", true).maybeSingle();
  if (!model) return NextResponse.json({ error: "Chưa có Model được bật. CHỦ SERVER cần cấu hình Provider và Model." }, { status: 503 });
  const { data: provider } = await db.from("ai_providers").select("*").eq("id", model.provider_id).eq("enabled", true).maybeSingle();
  if (!provider) return NextResponse.json({ error: "Provider của Model đang tắt hoặc chưa được cấu hình." }, { status: 503 });
  if (provider.provider_type === "local") return NextResponse.json({ error: "Local endpoint không thể truy cập từ Vercel serverless. Hãy dùng endpoint HTTPS công khai." }, { status: 400 });

  let secret: string | null = null;
  try { secret = await readProviderSecret(db, provider); }
  catch { return NextResponse.json({ error: "Không thể đọc API credential trong Vault." }, { status: 503 }); }
  const apiKey = getProviderAuth(provider, secret);
  if (!apiKey) return NextResponse.json({ error: "Provider chưa có API Key hoặc Vercel OIDC credential." }, { status: 503 });

  const inputLimit = Math.min(Number(model.input_token_limit || 12000), Number(runtimeConfig.global_input_token_limit || 12000));
  const approxInput = Math.ceil((agent.system_prompt.length + messages.reduce((n, m) => n + m.content.length, 0)) / 4);
  if (approxInput > inputLimit) return NextResponse.json({ error: "Nội dung vượt giới hạn input của Model. Hãy rút gọn hội thoại." }, { status: 413 });
  const maxTokens = Math.max(1, Math.min(
    Number(agent.max_output_tokens || 2048),
    Number(model.output_token_limit || 2048),
    Number(model.max_output_tokens || 2048),
    Number(runtimeConfig.global_output_token_limit || 2048)
  ));

  const anthropic = provider.provider_type === "anthropic";
  const baseUrl = provider.base_url || (anthropic ? "https://api.anthropic.com/v1" :
    provider.provider_type === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai" :
    provider.provider_type === "vercel_ai_gateway" ? "https://ai-gateway.vercel.sh/v1" : "https://api.openai.com/v1");
  const endpoint = baseUrl.replace(/\/$/, "") + (anthropic ? "/messages" : "/chat/completions");
  const headers: Record<string,string> = anthropic
    ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" }
    : { "authorization": "Bearer " + apiKey, "content-type": "application/json" };
  const requestPayload = anthropic
    ? { model: model.model_id, max_tokens: maxTokens, temperature: Number(agent.temperature ?? model.temperature ?? 0.4), system: agent.system_prompt, messages, stream: true }
    : { model: model.model_id, max_tokens: maxTokens, temperature: Number(agent.temperature ?? model.temperature ?? 0.4), messages: [{ role: "system", content: agent.system_prompt }, ...messages], stream: true, stream_options: { include_usage: true } };

  const started = Date.now();
  let upstream: Response;
  try {
    upstream = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(requestPayload), signal: AbortSignal.timeout(60000) });
  } catch {
    await db.from("ai_usage_logs").insert({ user_id: actor!.userId, user_role: actor!.role, agent_id: agent.id, provider_id: provider.id, model_id: model.id, success: false, error_code: "provider_unreachable", latency_ms: Date.now() - started });
    return NextResponse.json({ error: "Không kết nối được AI Provider. Hãy kiểm tra endpoint và trạng thái Provider." }, { status: 502 });
  }
  if (!upstream.ok || !upstream.body) {
    const detail = (await upstream.text().catch(() => "")).slice(0, 500);
    await db.from("ai_providers").update({ health_status: "unhealthy", last_error: "HTTP " + upstream.status, last_tested_at: new Date().toISOString() }).eq("id", provider.id);
    await db.from("ai_usage_logs").insert({ user_id: actor!.userId, user_role: actor!.role, agent_id: agent.id, provider_id: provider.id, model_id: model.id, success: false, error_code: "provider_http_" + upstream.status, latency_ms: Date.now() - started });
    return NextResponse.json({ error: "AI Provider trả về lỗi HTTP " + upstream.status + ".", detail }, { status: 502 });
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let fullText = "";
      let buffer = "";
      let inputTokens = 0;
      let outputTokens = 0;
      const reader = upstream.body!.getReader();
      const decoder = new TextDecoder();
      controller.enqueue(sse("meta", { conversation_id: conversationId, agent: agent.agent_key, model: model.model_id }));
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            const lines = part.split("\n");
            const dataLine = lines.find(line => line.startsWith("data:"));
            if (!dataLine) continue;
            const raw = dataLine.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            let packet: any;
            try { packet = JSON.parse(raw); } catch { continue; }
            const delta = anthropic
              ? (packet.type === "content_block_delta" ? packet.delta?.text : "")
              : packet.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta) {
              fullText += delta;
              controller.enqueue(sse("delta", { text: delta }));
            }
            const usage = packet.usage || packet.message?.usage;
            if (usage) {
              inputTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? inputTokens);
              outputTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? outputTokens);
            }
          }
        }
        if (!inputTokens) inputTokens = approxInput;
        if (!outputTokens) outputTokens = Math.ceil(fullText.length / 4);
        const cost = estimateCost(inputTokens, outputTokens, model);
        await db.from("ai_messages").insert({
          conversation_id: conversationId, user_id: actor!.userId, role: "assistant", content: fullText,
          provider_id: provider.id, model_id: model.id, input_tokens: inputTokens, output_tokens: outputTokens,
        });
        await db.from("ai_usage_logs").insert({
          user_id: actor!.userId, user_role: actor!.role, agent_id: agent.id, provider_id: provider.id, model_id: model.id,
          input_tokens: inputTokens, output_tokens: outputTokens, estimated_cost_usd: cost, latency_ms: Date.now() - started, success: true,
        });
        await db.from("ai_providers").update({ health_status: "healthy", last_error: null, last_tested_at: new Date().toISOString() }).eq("id", provider.id);
        controller.enqueue(sse("done", { input_tokens: inputTokens, output_tokens: outputTokens, estimated_cost_usd: cost }));
        controller.close();
      } catch {
        await db.from("ai_usage_logs").insert({
          user_id: actor!.userId, user_role: actor!.role, agent_id: agent.id, provider_id: provider.id, model_id: model.id,
          input_tokens: inputTokens, output_tokens: outputTokens, latency_ms: Date.now() - started, success: false, error_code: "stream_failed",
        });
        controller.enqueue(sse("error", { message: "Luồng AI bị gián đoạn. Nội dung đã nhận có thể chưa được lưu đầy đủ." }));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
