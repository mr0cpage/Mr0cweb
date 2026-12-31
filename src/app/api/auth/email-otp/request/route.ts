import { createHash, createHmac, randomInt } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { createServiceClient } from "@/lib/supabase/server";
import { accountStatus, findAuthUserByEmail } from "@/lib/resetKeyService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const lower = "abcdefghijklmnopqrstuvwxyz";
const upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const digits = "0123456789";
const symbols = Array.from("-!*@&^÷<₫");
const all = [...lower, ...upper, ...digits, ...symbols];
const makeCode = () => {
  const chars = [
    lower[randomInt(lower.length)],
    upper[randomInt(upper.length)],
    digits[randomInt(digits.length)],
    symbols[randomInt(symbols.length)],
  ];
  while (chars.length < 12) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

export async function POST(request: NextRequest) {
  const rootEmail = (process.env.MR0C_ROOT_AUTH_EMAIL || "").trim().toLowerCase();
  if (!rootEmail || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Server Owner chưa cấu hình email hoặc dịch vụ xác thực." }, { status: 503 });
  }
  if (!process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD) {
    return NextResponse.json({ error: "SMTP Gmail chưa được cấu hình trên Vercel." }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const identifier = typeof body.identifier === "string" ? body.identifier.trim().toLowerCase().slice(0, 254) : "";
  if (!identifier || identifier.length < 3) {
    return NextResponse.json({ error: "Nhập email hoặc username tài khoản MR0C." }, { status: 400 });
  }

  const db = createServiceClient();
  let user: { id: string; email?: string; app_metadata?: Record<string, unknown> } | null = null;
  if (identifier === "server" || identifier === rootEmail) {
    const found = await findAuthUserByEmail(db, rootEmail);
    user = found.user;
    if (found.error || !user || user.app_metadata?.role !== "admin") user = null;
  } else if (identifier.includes("@")) {
    const found = await findAuthUserByEmail(db, identifier);
    if (!found.error && found.user) user = found.user;
  } else {
    const { data: owner } = await db.from("manager_owner_accounts")
      .select("user_id,active").eq("username", identifier).maybeSingle();
    if (owner?.active) {
      const { data } = await db.auth.admin.getUserById(owner.user_id);
      user = data.user;
    } else {
      const { data: modder } = await db.from("manager_subaccounts")
        .select("user_id,active").eq("username", identifier).maybeSingle();
      if (modder?.active) {
        const { data } = await db.auth.admin.getUserById(modder.user_id);
        user = data.user;
      }
    }
  }

  if (!user?.id || !user.email) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản MR0C hợp lệ hoặc tài khoản đã bị khóa." }, { status: 404 });
  }
  const status = await accountStatus(db, user.id);
  if (!status?.active) {
    return NextResponse.json({ error: "Tài khoản không hoạt động hoặc không được phép đăng nhập." }, { status: 403 });
  }

  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const ipHash = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY).update(ip).digest("hex");
  const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const [{ count: ipCount }, { count: userCount }] = await Promise.all([
    db.from("manager_email_login_otps").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", tenMinutesAgo),
    db.from("manager_email_login_otps").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", oneMinuteAgo),
  ]);
  if ((ipCount || 0) >= 10 || (userCount || 0) >= 3) {
    return NextResponse.json({ error: "Bạn đã yêu cầu quá nhiều mã. Hãy đợi rồi thử lại." }, { status: 429 });
  }

  const code = makeCode();
  const htmlCode = code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const htmlUsername = String(status.username || "MR0C").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
  const { data: row, error: insertError } = await db.from("manager_email_login_otps").insert({
    user_id: user.id,
    account_email: user.email.toLowerCase(),
    delivery_email: user.email.toLowerCase(),
    code_hash: hash(code),
    ip_hash: ipHash,
    expires_at: expiresAt,
  }).select("id").single();
  if (insertError || !row) return NextResponse.json({ error: "Không tạo được mã đăng nhập." }, { status: 500 });

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_APP_PASSWORD },
  });
  try {
    await transporter.sendMail({
      from: `MR0C Manager <${process.env.SMTP_USER}>`,
      to: user.email,
      subject: "MR0C Manager — mã đăng nhập 12 ký tự",
      text: `Có yêu cầu đăng nhập tài khoản ${status.username} (${status.role}).\n\nMã xác minh: ${code}\n\nMã có hiệu lực trong 5 phút và chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #ddd;border-radius:14px"><h2>MR0C Manager</h2><p>Yêu cầu đăng nhập tài khoản <b>${htmlUsername}</b> · ${status.role}</p><p>Mã xác minh 12 ký tự:</p><div style="font-size:25px;font-weight:700;letter-spacing:3px;padding:18px 12px;background:#f3f4f6;border-radius:8px;text-align:center;word-break:break-all">${htmlCode}</div><p>Mã hết hạn sau 5 phút và chỉ sử dụng một lần.</p><p style="color:#666;font-size:13px">Nếu bạn không yêu cầu đăng nhập, hãy bỏ qua email này.</p></div>`,
    });
  } catch (error) {
    await db.from("manager_email_login_otps").delete().eq("id", row.id);
    console.error("MR0C login OTP email failed:", (error as { code?: string })?.code || "SEND_FAILED");
    return NextResponse.json({ error: "Không gửi được mã đến email tài khoản. Kiểm tra SMTP trên Vercel." }, { status: 502 });
  } finally {
    transporter.close();
  }
  return NextResponse.json({ ok: true, request_id: row.id, expires_at: expiresAt, delivery_email: user.email });
}
