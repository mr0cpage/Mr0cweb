import { createHmac, randomBytes } from "crypto";
import nodemailer from "nodemailer";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_TEMPLATES, escapeHtml, isEmail, isSafeHexColor, renderTemplate, sanitizeRecipients,
  type TemplateConfig, type TemplateKey,
} from "@/lib/resetKeyTemplates";

export const REQUEST_TTL_MS = 72 * 3600_000;

export function maskKey(key: string): string {
  return key.length <= 12 ? "****" : `${key.slice(0, 8)}…${key.slice(-4)}`;
}

export function clientIp(request: NextRequest): string {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function ipHashOf(ip: string): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY as string).update(ip).digest("hex");
}

export async function loadTemplate(db: SupabaseClient, key: TemplateKey): Promise<TemplateConfig> {
  const { data } = await db.from("reset_email_templates").select("config").eq("template_key", key).maybeSingle();
  return { ...DEFAULT_TEMPLATES[key], ...((data?.config as Partial<TemplateConfig>) ?? {}) };
}

export async function adminRecipients(db: SupabaseClient): Promise<string[]> {
  const cfg = await loadTemplate(db, "admin");
  const list = cfg.recipients?.length ? cfg.recipients : [process.env.MR0C_ROOT_AUTH_EMAIL || ""];
  return sanitizeRecipients(list);
}

export async function audit(db: SupabaseClient, actorId: string | null, eventType: string, severity: "info" | "warning" | "critical", summary: string, details: Record<string, unknown>) {
  await db.from("security_events").insert({ event_type: eventType, severity, summary, actor_id: actorId, details });
}

type MailVars = Record<string, string>;

export async function sendTemplatedMail(db: SupabaseClient, opts: {
  to: string; template: TemplateKey; vars: MailVars; requestRowId: string | null;
}): Promise<"sent" | "failed"> {
  const cfg = await loadTemplate(db, opts.template);
  const subject = renderTemplate(cfg.subject, opts.vars).replace(/[\r\n]+/g, " ").slice(0, 200);
  const bodyText = renderTemplate(cfg.body, opts.vars);
  const footerText = renderTemplate(cfg.footer, opts.vars);
  const signatureText = renderTemplate(cfg.signature, opts.vars);
  const headingText = renderTemplate(cfg.heading, opts.vars);
  const color = isSafeHexColor(cfg.brand_color) ? cfg.brand_color : DEFAULT_TEMPLATES[opts.template].brand_color;
  const avatar = cfg.avatar_url && /^https:\/\//.test(cfg.avatar_url)
    ? `<img src="${escapeHtml(cfg.avatar_url)}" alt="" width="48" height="48" style="border-radius:50%;display:block">` : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #ddd;border-radius:12px">`
    + `<div style="border-top:4px solid ${color};padding-top:12px;display:flex;gap:12px;align-items:center">${avatar}<strong>${escapeHtml(cfg.display_name)}</strong></div>`
    + `<h2 style="margin:16px 0 8px">${escapeHtml(headingText)}</h2>`
    + `<p style="line-height:1.6;white-space:normal">${escapeHtml(bodyText).replace(/\n/g, "<br>")}</p>`
    + `<p style="color:#666;font-size:13px">${escapeHtml(footerText)}</p>`
    + `<p>${escapeHtml(signatureText)}</p></div>`;
  const text = `${headingText}\n\n${bodyText}\n\n${signatureText}\n${footerText}`;
  const safeName = cfg.display_name.replace(/["\r\n]/g, "");

  let status: "sent" | "failed" = "sent";
  let messageId: string | null = null;
  let errorCode: string | null = null;
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_APP_PASSWORD },
  });
  try {
    const info = await transporter.sendMail({
      from: `"${safeName}" <${process.env.SMTP_USER}>`,
      to: opts.to,
      replyTo: isEmail(cfg.reply_to) ? cfg.reply_to : undefined,
      subject, text, html,
    });
    messageId = info.messageId ?? null;
  } catch (error) {
    status = "failed";
    errorCode = (error as { code?: string })?.code ?? "SEND_FAILED";
    console.error("[reset-key] mail delivery failed:", errorCode);
  } finally {
    transporter.close();
  }
  await db.from("reset_email_delivery_logs").insert({
    request_id: opts.requestRowId, recipient: opts.to, template_key: opts.template,
    delivery_status: status, provider_message_id: messageId, error_code: errorCode,
  });
  return status;
}

export function varsFor(row: {
  request_id: string; requester_role: string; requester_name: string; requester_email: string | null;
  product_id: string; license_id: string | null; requested_at: string; reason: string; status: string; expires_at: string;
  requester_user_id?: string | null;
}): MailVars {
  const fmt = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  return {
    account_id: row.requester_user_id ?? (row.license_id ? `KEY-${row.license_id.slice(0, 8)}` : "—"),
    username: row.requester_name || "Khách hàng",
    account_email: row.requester_email || "—",
    role: row.requester_role,
    product_id: row.product_id,
    key_id: row.license_id ?? "—",
    request_id: row.request_id,
    requested_at: fmt(row.requested_at),
    reason: row.reason,
    request_status: row.status,
    expires_at: fmt(row.expires_at),
  };
}

export async function notifyAdmins(db: SupabaseClient, row: Parameters<typeof varsFor>[0] & { id: string }) {
  const recipients = await adminRecipients(db);
  const vars = varsFor(row);
  const results: { recipient: string; status: "sent" | "failed" }[] = [];
  for (const to of recipients) {
    results.push({ recipient: to, status: await sendTemplatedMail(db, { to, template: "admin", vars, requestRowId: row.id }) });
  }
  return results;
}

export async function createResetRequest(db: SupabaseClient, input: {
  licenseId: string | null; keyMasked: string; productId: string;
  requesterRole: "user" | "modder" | "owner"; requesterUserId: string | null;
  requesterName: string; requesterEmail: string | null; reason: string; ipHash: string | null;
}) {
  const requestCode = "RST-" + randomBytes(4).toString("hex").toUpperCase();
  const now = new Date();
  const expires = new Date(now.getTime() + REQUEST_TTL_MS);
  const { data, error } = await db.from("key_reset_requests").insert({
    request_id: requestCode, license_id: input.licenseId, product_id: input.productId, key_masked: input.keyMasked,
    requester_role: input.requesterRole, requester_user_id: input.requesterUserId, requester_name: input.requesterName.slice(0, 120),
    requester_email: input.requesterEmail, reason: input.reason, status: "pending",
    requested_at: now.toISOString(), expires_at: expires.toISOString(), ip_hash: input.ipHash,
  }).select("id,request_id,license_id,product_id,requester_role,requester_user_id,requester_name,requester_email,reason,status,requested_at,expires_at").single();
  return { data, error };
}
