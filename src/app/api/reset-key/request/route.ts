import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { audit, clientIp, createResetRequest, findEligibleByEmail, ipHashOf, notifyAdmins, sendTemplatedMail, varsFor } from "@/lib/resetKeyService";
import { isEmail } from "@/lib/resetKeyTemplates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every request with a valid shape gets this same answer, so the caller cannot tell
// whether an email belongs to a Modder account or already has an open request.
const GENERIC = {
  ok: true,
  message: "Nếu email này thuộc tài khoản hợp lệ đang hoạt động, yêu cầu đã được gửi tới Server Owner. Liên kết khôi phục sẽ được gửi tới chính email đó sau khi được duyệt.",
};

export async function POST(request: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Server chưa cấu hình để nhận yêu cầu." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({}));
  if (typeof body.website === "string" && body.website.trim()) return NextResponse.json(GENERIC); // honeypot

  const db = createServiceClient();
  const ipHash = ipHashOf(clientIp(request));
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count: attempts } = await db.from("reset_request_attempts").select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).gte("created_at", hourAgo);
  if ((attempts || 0) >= 10) {
    return NextResponse.json({ error: "Bạn đã thử quá nhiều lần. Thử lại sau 1 giờ." }, { status: 429 });
  }
  await db.from("reset_request_attempts").insert({ ip_hash: ipHash });

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const reason = typeof body.reason === "string" ? body.reason.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim() : "";
  if (!isEmail(email) || reason.length < 10 || reason.length > 500) {
    return NextResponse.json({ error: "Email hoặc lý do không hợp lệ (lý do 10–500 ký tự)." }, { status: 400 });
  }

  // Identify the account on the server. The client never supplies an account id or role.
  const account = await findEligibleByEmail(db, email);
  if (!account) return NextResponse.json(GENERIC);

  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count: perAccount } = await db.from("account_reset_requests").select("id", { count: "exact", head: true })
    .eq("account_user_id", account.userId).gte("requested_at", dayAgo);
  if ((perAccount || 0) >= 3) return NextResponse.json(GENERIC);

  const { data: row, error } = await createResetRequest(db, {
    accountUserId: account.userId, username: account.username, email, role: account.role, reason, ipHash,
  });
  if (error?.code === "23505") return NextResponse.json(GENERIC); // open request already exists
  if (!row || error) return NextResponse.json({ error: "Không tạo được yêu cầu. Thử lại sau." }, { status: 500 });

  const adminMailResults = await notifyAdmins(db, row);
  if (!adminMailResults.length || adminMailResults.some((r) => r.status !== "sent")) {
    await audit(db, account.userId, "reset_key.admin_notify_failed", "warning", `Không gửi được email thông báo cho Server Owner: ${row.request_id}`, {
      request_id: row.request_id,
      recipients_count: adminMailResults.length,
      failed_count: adminMailResults.filter((r) => r.status !== "sent").length,
    });
  }
  const requesterMail = await sendTemplatedMail(db, {
    to: email, template: account.role === "modder" ? "modder" : "owner", requestRowId: row.id,
    vars: varsFor(row, { recovery_link: "Liên kết sẽ được gửi sau khi Server Owner duyệt yêu cầu." }),
  });
  await audit(db, account.userId, "reset_key.requested", "info", `Yêu cầu khôi phục mật khẩu: ${row.request_id}`, {
    request_id: row.request_id, account_username: account.username, requester_role: account.role,
    requester_mail_status: requesterMail,
  });
  return NextResponse.json(GENERIC);
}
