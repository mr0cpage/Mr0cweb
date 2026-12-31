import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { audit, loadSender, makeTransport, saveSender, smtpStatus } from "@/lib/resetKeyService";
import { isEmail } from "@/lib/resetKeyTemplates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: SMTP presence (never values), reply-to and verification state. Server Owner only.
export async function GET() {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const sender = await loadSender(gate.admin!.db);
  return NextResponse.json({ smtp: smtpStatus(), sender });
}

export async function PUT(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const replyTo = typeof body.reply_to === "string" ? body.reply_to.trim().toLowerCase() : "";
  if (replyTo && !isEmail(replyTo)) return NextResponse.json({ error: "Reply-To không phải email hợp lệ." }, { status: 400 });
  const db = gate.admin!.db;
  const current = await loadSender(db);
  // Changing the sender invalidates a previous verification.
  const { error } = await saveSender(db, { ...current, reply_to: replyTo, verified_state: "configured", checked_at: null, error_code: null }, gate.admin!.user.id);
  if (error) return NextResponse.json({ error: "Không lưu được cấu hình người gửi." }, { status: 500 });
  await audit(db, gate.admin!.user.id, "reset_key.sender_saved", "info", "Cập nhật Reply-To người gửi email reset", { reply_to_set: replyTo !== "" });
  return NextResponse.json({ ok: true });
}

// POST action=verify: open an SMTP connection with the configured credentials and record the result.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  if (body.action !== "verify") return NextResponse.json({ error: "Thao tác không được hỗ trợ." }, { status: 400 });
  const db = gate.admin!.db;
  const status = smtpStatus();
  const checkedAt = new Date().toISOString();
  let state: "verified" | "failed" = "failed";
  let errorCode: string | null = null;
  if (!status.user_set || !status.password_set) {
    errorCode = "SMTP_NOT_CONFIGURED";
  } else {
    const transporter = makeTransport();
    try {
      await transporter.verify();
      state = "verified";
    } catch (error) {
      errorCode = (error as { code?: string })?.code ?? "SMTP_VERIFY_FAILED";
    } finally {
      transporter.close();
    }
  }
  const current = await loadSender(db);
  await saveSender(db, { ...current, verified_state: state, checked_at: checkedAt, error_code: errorCode }, gate.admin!.user.id);
  await audit(db, gate.admin!.user.id, "reset_key.sender_verified", state === "verified" ? "info" : "warning",
    state === "verified" ? "Kiểm tra SMTP thành công" : `Kiểm tra SMTP thất bại: ${errorCode}`, { state, error_code: errorCode });
  return NextResponse.json({ ok: state === "verified", state, checked_at: checkedAt, error_code: errorCode });
}
