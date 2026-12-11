import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function isPrivateAddress(address: string) {
  const version = isIP(address);
  if (version === 4) {
    const p = address.split(".").map(Number);
    return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && (p[1] === 168 || p[1] === 0 || p[1] === 2)) ||
      (p[0] === 198 && (p[1] === 18 || p[1] === 19 || p[1] === 51)) ||
      (p[0] === 203 && p[1] === 0 && p[2] === 113);
  }
  if (version === 6) {
    const a = address.toLowerCase();
    if (a.startsWith("::ffff:")) return isPrivateAddress(a.slice(7));
    return a === "::" || a === "::1" || a.startsWith("fc") || a.startsWith("fd") ||
      a.startsWith("fe8") || a.startsWith("fe9") || a.startsWith("fea") ||
      a.startsWith("feb") || a.startsWith("ff") || a.startsWith("2001:db8:");
  }
  return true;
}

export async function validateWebhookUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { return "Địa chỉ webhook không hợp lệ."; }
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443") return "Webhook phải dùng HTTPS trên cổng chuẩn 443.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return "Tên máy chủ webhook không được phép.";
  const literal = isIP(host);
  const addresses = literal ? [{ address: host }] : await lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (!addresses.length || addresses.some(x => isPrivateAddress(x.address))) return "Webhook phải trỏ tới máy chủ công khai.";
  return null;
}

export async function queueWebhookEvent(db: any, eventType: string, payload: Record<string, unknown>) {
  const { data: endpoints, error } = await db.from("webhook_endpoints")
    .select("id,events").eq("is_active", true);
  if (error) { console.error("Webhook endpoint lookup failed:", error.message); return; }
  const matching = (endpoints || []).filter((e: any) => !Array.isArray(e.events) || e.events.length === 0 || e.events.includes("*") || e.events.includes(eventType));
  if (!matching.length) return;
  const now = new Date().toISOString();
  const rows = matching.map((e: any) => ({ endpoint_id: e.id, event_type: eventType, payload, attempt_count: 0, success: false, next_attempt_at: now }));
  const { error: insertError } = await db.from("webhook_deliveries").insert(rows);
  if (insertError) console.error("Webhook queue insert failed:", insertError.message);
}

export async function deliverWebhook(db: any, delivery: any) {
  const { data: endpoint, error } = await db.from("webhook_endpoints")
    .select("id,endpoint_url,signing_secret,is_active").eq("id", delivery.endpoint_id).maybeSingle();
  if (error || !endpoint || !endpoint.is_active) {
    await db.from("webhook_deliveries").update({ locked_at: null, next_attempt_at: null, last_error: "Endpoint không tồn tại hoặc đã tắt.", updated_at: new Date().toISOString() }).eq("id", delivery.id);
    return "skipped";
  }
  const unsafe = await validateWebhookUrl(endpoint.endpoint_url);
  if (unsafe) {
    await db.from("webhook_deliveries").update({ locked_at: null, next_attempt_at: null, last_error: unsafe, updated_at: new Date().toISOString() }).eq("id", delivery.id);
    return "blocked";
  }
  const body = JSON.stringify({ id: delivery.id, type: delivery.event_type, created_at: delivery.created_at, data: delivery.payload });
  const signature = createHmac("sha256", endpoint.signing_secret).update(body).digest("hex");
  try {
    const response = await fetch(endpoint.endpoint_url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(9000),
      headers: { "Content-Type": "application/json", "X-MR0C-Event": delivery.event_type, "X-MR0C-Delivery": delivery.id, "X-MR0C-Signature": "sha256=" + signature, "User-Agent": "MR0C-Webhook/1.0" },
      body,
    });
    const excerpt = (await response.text().catch(() => "")).slice(0, 1000);
    const ok = response.status >= 200 && response.status < 300;
    const retry = !ok && Number(delivery.attempt_count) < 5;
    const delaySeconds = Math.min(3600, 60 * (2 ** Math.max(0, Number(delivery.attempt_count) - 1)));
    await db.from("webhook_deliveries").update({
      response_status: response.status, response_excerpt: excerpt, success: ok,
      delivered_at: ok ? new Date().toISOString() : null,
      next_attempt_at: retry ? new Date(Date.now() + delaySeconds * 1000).toISOString() : null,
      locked_at: null, last_error: ok ? null : "HTTP " + response.status,
      updated_at: new Date().toISOString(),
    }).eq("id", delivery.id);
    return ok ? "delivered" : retry ? "retry" : "failed";
  } catch (error) {
    const retry = Number(delivery.attempt_count) < 5;
    const delaySeconds = Math.min(3600, 60 * (2 ** Math.max(0, Number(delivery.attempt_count) - 1)));
    await db.from("webhook_deliveries").update({
      success: false, locked_at: null,
      next_attempt_at: retry ? new Date(Date.now() + delaySeconds * 1000).toISOString() : null,
      last_error: error instanceof Error ? error.message.slice(0, 500) : "Network error",
      updated_at: new Date().toISOString(),
    }).eq("id", delivery.id);
    return retry ? "retry" : "failed";
  }
}
