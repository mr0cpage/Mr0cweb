import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { accountStatus, audit, generateRecoveryLink, sendTemplatedMail, varsFor, type RequestRow } from "@/lib/resetKeyService";
import { resolveSiteOrigin } from "@/lib/siteUrl";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TemplateKey } from "@/lib/resetKeyTemplates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const STATUSES = ["pending", "processing", "completed", "rejected", "failed", "expired"] as const;
const LABEL: Record<string, string> = { completed: "Đã gửi liên kết", rejected: "Đã từ chối", failed: "Thất bại", expired: "Hết hạn" };

// Tells the account owner the outcome. The recovery link travels only in the approval email.
async function notifyAccount(db: SupabaseClient, row: RequestRow, status: string, detail: string, recoveryLink?: string) {
  const vars = { ...varsFor({ ...row, status }, { recovery_link: recoveryLink ?? "" }), request_status: LABEL[status] ?? status, reason: detail };
  return sendTemplatedMail(db, { to: row.account_email, template: roleTemplate(row.requester_role), vars, requestRowId: row.id });
}

const roleTemplate = (role: string): TemplateKey => (role === "owner" || role === "admin" ? "owner" : "modder");

const SELECT = "id,request_id,account_user_id,account_username,account_email,requester_role,reason,status,requested_at,expires_at,processed_at,rejection_reason,failure_reason";

// GET: list, stats, delivery summary. Server Owner only.
export async function GET(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const sp = request.nextUrl.searchParams;

  await db.from("account_reset_requests").update({ status: "expired" })
    .eq("status", "pending").lt("expires_at", new Date().toISOString());
  // A claim that never finished (function crash) must not stay "processing" forever.
  await db.from("account_reset_requests").update({
    status: "failed", processed_at: new Date().toISOString(),
    failure_reason: "Quá thời gian xử lý. Kiểm tra email đã gửi chưa, rồi yêu cầu lại nếu cần.",
  }).eq("status", "processing").lt("processed_at", new Date(Date.now() - 10 * 60_000).toISOString());

  let q = db.from("account_reset_requests").select(SELECT).order("requested_at", { ascending: false }).limit(200);
  const status = sp.get("status") || "";
  if ((STATUSES as readonly string[]).includes(status)) q = q.eq("status", status);
  const search = (sp.get("q") || "").replace(/[%_,()]/g, "").trim().slice(0, 40);
  if (search) q = q.or(`request_id.ilike.%${search}%,account_username.ilike.%${search}%`);
  const { data: rows, error } = await q;
  if (error) return NextResponse.json({ error: "Không tải được danh sách yêu cầu." }, { status: 500 });

  const counts = await Promise.all(["total", ...STATUSES].map(async (s) => {
    let c = db.from("account_reset_requests").select("id", { count: "exact", head: true });
    if (s !== "total") c = c.eq("status", s);
    const { count } = await c;
    return [s, count || 0] as const;
  }));
  const ids = (rows ?? []).map((r) => r.id);
  const { data: logs } = ids.length
    ? await db.from("reset_email_delivery_logs").select("request_id,delivery_status").in("request_id", ids)
    : { data: [] as { request_id: string; delivery_status: string }[] };
  const deliveries: Record<string, { sent: number; failed: number }> = {};
  for (const l of logs ?? []) {
    const d = (deliveries[l.request_id] ??= { sent: 0, failed: 0 });
    if (l.delivery_status === "sent") d.sent++; else d.failed++;
  }
  return NextResponse.json({ rows: rows ?? [], stats: Object.fromEntries(counts), deliveries });
}

// POST: approve or reject. Server Owner only. Never triggered by a GET link.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const reviewerId = gate.admin!.user.id;
  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Mã yêu cầu không hợp lệ." }, { status: 400 });

  const { data: row } = await db.from("account_reset_requests").select(SELECT).eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Không tìm thấy yêu cầu." }, { status: 404 });
  const now = new Date().toISOString();

  if (body.action === "reject") {
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (reason.length < 3) return NextResponse.json({ error: "Bắt buộc nhập lý do từ chối." }, { status: 400 });
    const { data: claimed } = await db.from("account_reset_requests")
      .update({ status: "rejected", processed_at: now, processed_by: reviewerId, rejection_reason: reason })
      .eq("id", id).eq("status", "pending").select("id").maybeSingle();
    if (!claimed) return NextResponse.json({ error: "Yêu cầu đã được xử lý hoặc đã hết hạn." }, { status: 409 });
    await notifyAccount(db, row as RequestRow, "rejected", reason);
    await audit(db, reviewerId, "reset_key.rejected", "warning", `Từ chối khôi phục mật khẩu: ${row.request_id}`, { request_id: row.request_id, reason });
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  if (body.action !== "approve") return NextResponse.json({ error: "Thao tác không được hỗ trợ." }, { status: 400 });
  if (row.status !== "pending") return NextResponse.json({ error: "Yêu cầu đã được xử lý hoặc không còn hiệu lực." }, { status: 409 });
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.from("account_reset_requests").update({ status: "expired" }).eq("id", id).eq("status", "pending");
    return NextResponse.json({ error: "Yêu cầu đã hết hạn." }, { status: 409 });
  }

  if (row.account_user_id === reviewerId && body.confirm_self !== true) {
    return NextResponse.json(
      { error: "Đây là yêu cầu khôi phục cho chính tài khoản Server Owner của bạn. Xác nhận để tiếp tục gửi liên kết đặt lại.", code: "confirm_self" },
      { status: 409 }
    );
  }

  // Claim first, so a double click sends one link, not two.
  const { data: claimed } = await db.from("account_reset_requests")
    .update({ status: "processing", processed_by: reviewerId, processed_at: new Date().toISOString() }).eq("id", id).eq("status", "pending").select("id").maybeSingle();
  if (!claimed) return NextResponse.json({ error: "Yêu cầu đang được xử lý bởi người khác." }, { status: 409 });

  const fail = async (message: string) => {
    await db.from("account_reset_requests").update({ status: "failed", processed_at: new Date().toISOString(), failure_reason: message }).eq("id", id);
    await notifyAccount(db, row as RequestRow, "failed", message);
    await audit(db, reviewerId, "reset_key.failed", "critical", `Khôi phục mật khẩu thất bại: ${row.request_id}`, { request_id: row.request_id, reason: message });
    return NextResponse.json({ error: message, status: "failed" }, { status: 500 });
  };

  // The account must still exist, still be the same role, and still own this email.
  const status = await accountStatus(db, row.account_user_id);
  if (!status || status.role !== row.requester_role || status.email !== row.account_email.toLowerCase()) {
    return fail("Tài khoản không còn hợp lệ hoặc email/vai trò đã thay đổi.");
  }
  if (!status.active) return fail("Tài khoản đã bị khóa.");

  const link = await generateRecoveryLink(db, row.account_email, resolveSiteOrigin(request));
  if (!link) return fail("Không tạo được liên kết khôi phục.");

  // Send only to the account's own mailbox. The link is not stored and not put in any admin message.
  const sent = await sendTemplatedMail(db, {
    to: row.account_email, template: roleTemplate(row.requester_role), requestRowId: row.id,
    vars: { ...varsFor({ ...(row as RequestRow), status: "completed" }, { recovery_link: link }), request_status: LABEL.completed, reason: "Liên kết dùng một lần, hết hạn sau thời gian Supabase quy định." },
  });
  if (sent !== "sent") return fail("Gửi email liên kết khôi phục thất bại. Yêu cầu chưa hoàn tất.");

  await db.from("account_reset_requests").update({ status: "completed", processed_at: new Date().toISOString() }).eq("id", id);
  await audit(db, reviewerId, "reset_key.completed", "info", `Đã gửi liên kết khôi phục: ${row.request_id}`, {
    request_id: row.request_id, account_username: row.account_username,
  });
  return NextResponse.json({ ok: true, status: "completed" });
}
