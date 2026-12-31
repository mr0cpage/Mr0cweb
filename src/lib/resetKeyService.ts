import { createHmac, randomBytes } from "crypto";
import nodemailer from "nodemailer";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_TEMPLATES, escapeHtml, isEmail, isSafeHexColor, renderTemplate, sanitizeRecipients,
  type TemplateConfig, type TemplateKey,
} from "@/lib/resetKeyTemplates";

export const REQUEST_TTL_MS = 72 * 3600_000;

export function clientIp(request: NextRequest): string {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function ipHashOf(ip: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export async function loadTemplate(db: SupabaseClient, key: TemplateKey): Promise<TemplateConfig> {
  const { data } = await db.from("reset_email_templates").select("config").eq("template_key", key).maybeSingle();
  return { ...DEFAULT_TEMPLATES[key], ...((data?.config as Partial<TemplateConfig>) ?? {}) };
}

export async function adminRecipients(db: SupabaseClient): Promise<string[]> {
  const cfg = await loadTemplate(db, "admin");
  const list = cfg.recipients?.length ? cfg.recipients : [process.env.MR0C_ROOT_AUTH_EMAIL || ""];
  const cleaned = sanitizeRecipients(list);
  if (!cleaned.length) {
    console.warn("[reset] adminRecipients is empty; configure admin template recipients or MR0C_ROOT_AUTH_EMAIL.");
  }
  return cleaned;
}

export const SENDER_KEY = "reset_email_sender";

export type SenderSettings = {
  reply_to: string;
  verified_state: "configured" | "verified" | "failed";
  checked_at: string | null;
  error_code: string | null;
};

export async function loadSender(db: SupabaseClient): Promise<SenderSettings> {
  const { data } = await db.from("mroc_system_settings").select("setting_value").eq("setting_key", SENDER_KEY).maybeSingle();
  const v = (data?.setting_value ?? {}) as Partial<SenderSettings>;
  return {
    reply_to: typeof v.reply_to === "string" ? v.reply_to : "",
    verified_state: v.verified_state === "verified" || v.verified_state === "failed" ? v.verified_state : "configured",
    checked_at: typeof v.checked_at === "string" ? v.checked_at : null,
    error_code: typeof v.error_code === "string" ? v.error_code : null,
  };
}

export async function saveSender(db: SupabaseClient, next: SenderSettings, actorId: string) {
  return db.from("mroc_system_settings").upsert({
    setting_key: SENDER_KEY, setting_value: next, updated_by: actorId, updated_at: new Date().toISOString(),
  });
}

// Which SMTP values exist. Never returns the values themselves.
export function smtpStatus() {
  const user = (process.env.SMTP_USER || "").trim();
  return {
    user_set: user.length > 0,
    user_masked: user ? user.replace(/^(.{2}).*(@.*)$/, "$1***$2") : "",
    password_set: (process.env.SMTP_APP_PASSWORD || "").length > 0,
  };
}

export function makeTransport() {
  return nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_APP_PASSWORD },
  });
}

export async function audit(db: SupabaseClient, actorId: string | null, eventType: string, severity: "info" | "warning" | "critical", summary: string, details: Record<string, unknown>) {
  await db.from("security_events").insert({ event_type: eventType, severity, summary, actor_id: actorId, details });
}

type MailVars = Record<string, string>;

// Sends one templated email and logs the outcome. Never throws: a failed send is recorded, not hidden.
export async function sendTemplatedMail(db: SupabaseClient, opts: {
  to: string; template: TemplateKey; vars: MailVars; requestRowId: string | null;
}): Promise<"sent" | "failed"> {
  const cfg = await loadTemplate(db, opts.template);
  const subject = renderTemplate(cfg.subject, opts.vars).replace(/[\r\n]+/g, " ").slice(0, 200);
  const headingText = renderTemplate(cfg.heading, opts.vars);
  const bodyText = renderTemplate(cfg.body, opts.vars);
  const footerText = renderTemplate(cfg.footer, opts.vars);
  const signatureText = renderTemplate(cfg.signature, opts.vars);
  const sender = await loadSender(db);
  const replyTo = isEmail(cfg.reply_to) ? cfg.reply_to : (isEmail(sender.reply_to) ? sender.reply_to : undefined);
  const color = isSafeHexColor(cfg.brand_color) ? cfg.brand_color : DEFAULT_TEMPLATES[opts.template].brand_color;
  let safeAvatarUrl = "";
  if (cfg.avatar_url) {
    try {
      const parsedAvatar = new URL(cfg.avatar_url);
      if (parsedAvatar.protocol === "https:") safeAvatarUrl = parsedAvatar.toString();
    } catch {}
  }
  const avatar = safeAvatarUrl
    ? `<img src="${escapeHtml(safeAvatarUrl)}" alt="" width="48" height="48" style="border-radius:50%;display:block">` : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #ddd;border-radius:12px">`
    + `<div style="border-top:4px solid ${color};padding-top:12px;display:flex;gap:12px;align-items:center">${avatar}<strong>${escapeHtml(cfg.display_name)}</strong></div>`
    + `<h2 style="margin:16px 0 8px">${escapeHtml(headingText)}</h2>`
    + `<p style="line-height:1.6">${escapeHtml(bodyText).replace(/\n/g, "<br>")}</p>`
    + `<p style="color:#666;font-size:13px">${escapeHtml(footerText)}</p>`
    + `<p>${escapeHtml(signatureText)}</p></div>`;
  const text = `${headingText}\n\n${bodyText}\n\n${signatureText}\n${footerText}`;
  const safeName = cfg.display_name.replace(/["\r\n]/g, "");

  let status: "sent" | "failed" = "sent";
  let messageId: string | null = null;
  let errorCode: string | null = null;
  const smtp = smtpStatus();
  if (!smtp.user_set || !smtp.password_set) {
    status = "failed";
    errorCode = "SMTP_NOT_CONFIGURED";
    console.error("[reset] mail delivery skipped:", errorCode);
  } else {
    const transporter = makeTransport();
    try {
      const info = await transporter.sendMail({
        from: `"${safeName}" <${process.env.SMTP_USER}>`,
        to: opts.to,
        replyTo,
        subject, text, html,
      });
      messageId = info.messageId ?? null;
    } catch (error) {
      status = "failed";
      errorCode = (error as { code?: string })?.code ?? "SEND_FAILED";
      console.error("[reset] mail delivery failed:", errorCode);
    } finally {
      transporter.close();
    }
  }
  await db.from("reset_email_delivery_logs").insert({
    request_id: opts.requestRowId, recipient: opts.to, template_key: opts.template,
    delivery_status: status, provider_message_id: messageId, error_code: errorCode,
  });
  return status;
}

export type RequesterRole = "modder" | "owner" | "admin";

export type RequestRow = {
  id: string; request_id: string; account_user_id: string; account_username: string; account_email: string;
  requester_role: RequesterRole; reason: string; status: string; requested_at: string; expires_at: string;
};

// Current state of a Modder or Owner account. Null for the Server Owner, for unknown users, and for
// any role that cannot use password recovery.
export async function accountStatus(db: SupabaseClient, userId: string): Promise<
  { role: RequesterRole; username: string; active: boolean; email: string } | null
> {
  const { data: userData } = await db.auth.admin.getUserById(userId);
  const user = userData?.user;
  if (!user?.email) return null;
  const appRole = user.app_metadata?.role;
  if (appRole === "admin_sub") {
    const { data } = await db.from("manager_subaccounts").select("username,active").eq("user_id", userId).maybeSingle();
    return data ? { role: "modder", username: data.username, active: !!data.active, email: user.email.toLowerCase() } : null;
  }
  if (appRole === "admin_owner") {
    const { data } = await db.from("manager_owner_accounts").select("username,active").eq("user_id", userId).maybeSingle();
    return data ? { role: "owner", username: data.username, active: !!data.active, email: user.email.toLowerCase() } : null;
  }
  // The Server Owner is recognised only by the configured root email. Active while that account exists.
  if (appRole === "admin" && user.email.toLowerCase() === (process.env.MR0C_ROOT_AUTH_EMAIL || "").trim().toLowerCase()) {
    return { role: "admin", username: "Server Owner", active: true, email: user.email.toLowerCase() };
  }
  return null;
}

// Paginated lookup across all Supabase Auth users so accounts past page 1 are never missed.
export async function findAuthUserByEmail(db: SupabaseClient, email: string) {
  const target = email.trim().toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage });
    if (error) return { user: null, error };
    const users = data?.users ?? [];
    const match = users.find((u) => u.email?.toLowerCase() === target);
    if (match) return { user: match, error: null };
    if (users.length < perPage) break;
  }
  return { user: null, error: null };
}

// Finds the eligible Modder, Owner, or Server Owner account that owns this email. Null if none.
export async function findEligibleByEmail(db: SupabaseClient, email: string): Promise<
  { userId: string; role: RequesterRole; username: string } | null
> {
  const { user, error } = await findAuthUserByEmail(db, email);
  if (error || !user) return null;
  const status = await accountStatus(db, user.id);
  if (!status || !status.active) return null;
  return { userId: user.id, role: status.role, username: status.username };
}

export function varsFor(row: RequestRow, extra: Partial<Record<"recovery_link", string>> = {}): MailVars {
  const fmt = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  return {
    account_id: row.account_user_id,
    username: row.account_username || (row.requester_role === "owner" ? "Owner" : "Modder"),
    account_email: row.account_email,
    role: row.requester_role,
    request_id: row.request_id,
    requested_at: fmt(row.requested_at),
    reason: row.reason,
    request_status: row.status,
    expires_at: fmt(row.expires_at),
    recovery_link: extra.recovery_link ?? "",
  };
}

// Admin notification. The recovery link is deliberately never part of these variables.
export async function notifyAdmins(db: SupabaseClient, row: RequestRow) {
  const vars = varsFor(row);
  const results: { recipient: string; status: "sent" | "failed" }[] = [];
  for (const to of await adminRecipients(db)) {
    results.push({ recipient: to, status: await sendTemplatedMail(db, { to, template: "admin", vars, requestRowId: row.id }) });
  }
  return results;
}

// Creates a one-time Supabase recovery link for the account. It is returned only to the caller
// that will email it to the account's own address. It is never stored or logged.
export async function generateRecoveryLink(db: SupabaseClient, email: string, origin: string): Promise<string | null> {
  const redirectTo = `${origin.replace(/\/+$/, "")}/reset-password`;
  const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
  if (error || !data?.properties?.action_link) return null;
  return data.properties.action_link;
}

export async function createResetRequest(db: SupabaseClient, input: {
  accountUserId: string; username: string; email: string; role: RequesterRole; reason: string; ipHash: string | null;
}) {
  const requestCode = "RST-" + randomBytes(4).toString("hex").toUpperCase();
  const now = new Date();
  const { data, error } = await db.from("account_reset_requests").insert({
    request_id: requestCode, account_user_id: input.accountUserId, account_username: input.username.slice(0, 64),
    account_email: input.email, requester_role: input.role, reason: input.reason, status: "pending",
    requested_at: now.toISOString(), expires_at: new Date(now.getTime() + REQUEST_TTL_MS).toISOString(), ip_hash: input.ipHash,
  }).select("id,request_id,account_user_id,account_username,account_email,requester_role,reason,status,requested_at,expires_at").single();
  return { data: data as RequestRow | null, error };
}
