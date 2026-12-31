// Pure helpers shared by server routes and client components. No Node-only imports here.

export const TEMPLATE_KEYS = ["owner", "modder", "user", "admin"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const ALLOWED_VARS = [
  "account_id", "username", "account_email", "role", "request_id", "requested_at",
  "reason", "request_status", "expires_at", "recovery_link",
] as const;

// Never allowed in the admin notification: the recovery link must reach only the account's own mailbox.
export const ADMIN_FORBIDDEN_VARS = ["recovery_link"] as const;

export type TemplateConfig = {
  display_name: string;
  subject: string;
  heading: string;
  body: string;
  footer: string;
  signature: string;
  brand_color: string;
  avatar_url: string;
  reply_to: string;
  recipients?: string[];
};

const base = {
  footer: "Email tự động của MR0C Manager. Vui lòng không trả lời trực tiếp.",
  signature: "Đội ngũ MR0C",
  brand_color: "#3b82f6",
  avatar_url: "",
  reply_to: "",
};

export const DEFAULT_TEMPLATES: Record<TemplateKey, TemplateConfig> = {
  owner: {
    ...base,
    display_name: "MR0C OWNER",
    subject: "[MR0C OWNER] Khôi phục mật khẩu {{request_id}}",
    heading: "Yêu cầu khôi phục mật khẩu",
    body: "Xin chào {{username}},\nYêu cầu khôi phục mật khẩu cho tài khoản {{account_email}} đã được ghi nhận lúc {{requested_at}}.\nMã yêu cầu: {{request_id}}\nTrạng thái: {{request_status}}\nHết hạn: {{expires_at}}\n\nLiên kết đặt lại mật khẩu (dùng một lần):\n{{recovery_link}}",
  },
  modder: {
    ...base,
    display_name: "MR0C MODDER",
    subject: "[MR0C MODDER] Khôi phục mật khẩu {{request_id}}",
    heading: "Yêu cầu khôi phục mật khẩu",
    body: "Xin chào {{username}},\nYêu cầu khôi phục mật khẩu cho tài khoản {{account_email}} đã được ghi nhận lúc {{requested_at}}.\nMã yêu cầu: {{request_id}}\nTrạng thái: {{request_status}}\nHết hạn: {{expires_at}}\n\nLiên kết đặt lại mật khẩu (dùng một lần):\n{{recovery_link}}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.",
  },
  user: {
    ...base,
    display_name: "MR0C USER",
    subject: "[MR0C] Khôi phục mật khẩu {{request_id}}",
    heading: "Yêu cầu khôi phục mật khẩu",
    body: "Xin chào,\nYêu cầu khôi phục mật khẩu đã được ghi nhận.\nMã yêu cầu: {{request_id}}\nTrạng thái: {{request_status}}\n\n{{recovery_link}}",
  },
  admin: {
    ...base,
    display_name: "MR0C SECURITY SYSTEM",
    subject: "[MR0C] Yêu cầu khôi phục mật khẩu {{request_id}}",
    heading: "Có yêu cầu khôi phục mật khẩu cần duyệt",
    body: "Vai trò: {{role}}\nTài khoản: {{account_id}} ({{username}})\nEmail: {{account_email}}\nMã yêu cầu: {{request_id}}\nThời điểm: {{requested_at}}\nLý do: {{reason}}\nTrạng thái: {{request_status}}\nHết hạn: {{expires_at}}\nVào MR0C Manager > Reset Key để duyệt hoặc từ chối. Liên kết đặt lại mật khẩu không được gửi trong email này.",
    recipients: [],
  },
};

export const SAMPLE_VARS: Record<string, string> = {
  account_id: "00000000-0000-0000-0000-000000000000", username: "modder-mau", account_email: "mau@example.com",
  role: "modder", request_id: "RST-DEMO0001", requested_at: "27/12/2026 10:00", reason: "Quên mật khẩu, cần khôi phục",
  request_status: "Đã duyệt", expires_at: "28/12/2026 10:00", recovery_link: "https://example.com/mau-lien-ket",
};

const VAR_RE = /\{\{\s*(\w+)\s*\}\}/g;

export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(VAR_RE, (_, k: string) =>
    (ALLOWED_VARS as readonly string[]).includes(k) ? (vars[k] ?? "") : "");
}

export function unknownVars(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(VAR_RE)) {
    if (!(ALLOWED_VARS as readonly string[]).includes(m[1])) found.push(m[1]);
  }
  return found;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

export function isEmail(v: unknown): v is string {
  return typeof v === "string" && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

export function isSafeHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

export function sanitizeRecipients(list: unknown[]): string[] {
  const out = new Set<string>();
  for (const v of list) {
    if (typeof v === "string" && isEmail(v.trim().toLowerCase())) out.add(v.trim().toLowerCase());
    if (out.size >= 5) break;
  }
  return [...out];
}

const LIMITS: Record<Exclude<keyof TemplateConfig, "recipients" | "brand_color" | "avatar_url" | "reply_to">, number> = {
  display_name: 40, subject: 150, heading: 120, body: 3000, footer: 300, signature: 120,
};

// Validates a template edit. Returns a cleaned config or an error message in Vietnamese.
export function validateTemplateInput(key: TemplateKey, input: unknown): { config?: TemplateConfig; error?: string } {
  if (!input || typeof input !== "object") return { error: "Dữ liệu template không hợp lệ." };
  const src = input as Record<string, unknown>;
  const out = {} as TemplateConfig;
  for (const field of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const v = typeof src[field] === "string" ? (src[field] as string).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim() : "";
    if (!v && field !== "footer" && field !== "signature") return { error: `Thiếu nội dung: ${field}.` };
    if (v.length > LIMITS[field]) return { error: `${field} vượt quá ${LIMITS[field]} ký tự.` };
    const bad = unknownVars(v);
    if (bad.length) return { error: `Biến không hợp lệ trong ${field}: {{${bad[0]}}}.` };
    out[field] = v;
  }
  const color = typeof src.brand_color === "string" ? src.brand_color : "";
  if (!isSafeHexColor(color)) return { error: "Màu thương hiệu phải có dạng #RRGGBB." };
  out.brand_color = color;
  const avatar = typeof src.avatar_url === "string" ? src.avatar_url.trim() : "";
  if (avatar && (!/^https:\/\//.test(avatar) || avatar.length > 500)) return { error: "Avatar phải là URL HTTPS." };
  out.avatar_url = avatar;
  const reply = typeof src.reply_to === "string" ? src.reply_to.trim() : "";
  if (reply && !isEmail(reply)) return { error: "Reply-To không phải email hợp lệ." };
  out.reply_to = reply;
  if (key === "admin") {
    for (const f of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
      if (ADMIN_FORBIDDEN_VARS.some((v) => (out[f] as string).includes(`{{${v}}}`))) {
        return { error: `Template gửi cho Chủ SV không được chứa {{${ADMIN_FORBIDDEN_VARS[0]}}}.` };
      }
    }
    const list = Array.isArray(src.recipients) ? src.recipients : [];
    out.recipients = sanitizeRecipients(list);
    if (!out.recipients.length) return { error: "Cần ít nhất một Gmail nhận thông báo." };
  }
  return { config: out };
}
