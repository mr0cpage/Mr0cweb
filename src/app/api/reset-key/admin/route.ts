import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { audit, sendTemplatedMail, varsFor } from "@/lib/resetKeyService";
import { isEmail, type TemplateKey } from "@/lib/resetKeyTemplates";
import type { SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const STATUSES = ["pending", "processing", "completed", "rejected", "failed", "expired"] as const;
const LABEL: Record<string, string> = { completed: "Đã hoàn tất", rejected: "Đã từ chối", failed: "Thất bại", expired: "Hết hạn" };
const roleTemplate = (role: string): TemplateKey => (role === "owner" || role === "modder" ? role : "user");

type Row = {
  id: string; request_id: string; license_id: string | null; product_id: string; requester_role: string;
  requester_user_id: string | null; requester_name: string; requester_email: string | null; reason: string;
  status: string; requested_at: string; expires_at: string; processed_at: string | null; processed_by: string | null;
  rejection_reason: string | null; failure_reason: string | null;
};

// Notify the requester about the final outcome. Skipped when no email was supplied.
async function notifyRequester(db: SupabaseClient, row: Row, status: string, detail: string | null) {
  if (!row.requester_email || !isEmail(row.requester_email)) return;
  const vars = { ...varsFor({ ...row, status }), request_status: LABEL[status] ?? status, reason: detail ?? row.reason };
  await sendTemplatedMail(db, { to: row.requester_email, template: roleTemplate(row.requester_role), vars, requestRowId: row.id });
}

// GET: list + stats + delivery summary. Server Owner only (approvals.review).
export async function GET(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const sp = request.nextUrl.searchParams;

  await db.from("key_reset_requests").update({ status: "expired" })
    .eq("status", "pending").lt("expires_at", new Date().toISOString());

  let q = db.from("key_reset_requests")
    .select("id,request_id,license_id,product_id,key_masked,requester_role,requester_name,requester_email,reason,status,requested_at,expires_at,processed_at,processed_by,rejection_reason,failure_reason,revoked_device_count")
    .order("requested_at", { ascending: false }).limit(200);
  const status = sp.get("status") || "";
  if ((STATUSES as readonly string[]).includes(status)) q = q.eq("status", status);
  const product = (sp.get("product") || "").trim();
  if (product && /^[a-z0-9._-]{1,64}$/i.test(product)) q = q.eq("product_id", product);
  const search = (sp.get("q") || "").replace(/[%_,()]/g, "").trim().slice(0, 40);
  if (search) q = q.ilike("request_id", `%${search}%`);
  const { data: rows, error } = await q;
  if (error) return NextResponse.json({ error: "Không tải được danh sách yêu cầu." }, { status: 500 });

  const counts = await Promise.all(["total", ...STATUSES].map(async (s) => {
    let c = db.from("key_reset_requests").select("id", { count: "exact", head: true });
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

// POST: approve or reject. Server Owner only. Never approved by a GET request.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const reviewerId = gate.admin!.user.id;
  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Mã yêu cầu không hợp lệ." }, { status: 400 });

  const { data: row } = await db.from("key_reset_requests").select("*").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Không tìm thấy yêu cầu." }, { status: 404 });
  const now = new Date().toISOString();

  if (body.action === "reject") {
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (reason.length < 3) return NextResponse.json({ error: "Bắt buộc nhập lý do từ chối." }, { status: 400 });
    const { data: claimed } = await db.from("key_reset_requests")
      .update({ status: "rejected", processed_at: now, processed_by: reviewerId, rejection_reason: reason })
      .eq("id", id).eq("status", "pending").select("id").maybeSingle();
    if (!claimed) return NextResponse.json({ error: "Yêu cầu đã được xử lý hoặc đã hết hạn." }, { status: 409 });
    await notifyRequester(db, row as Row, "rejected", reason);
    await audit(db, reviewerId, "reset_key.rejected", "warning", `Từ chối reset key: ${row.request_id}`, { request_id: row.request_id, reason });
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  if (body.action !== "approve") return NextResponse.json({ error: "Thao tác không được hỗ trợ." }, { status: 400 });
  if (row.status !== "pending") return NextResponse.json({ error: "Yêu cầu đã được xử lý hoặc không còn hiệu lực." }, { status: 409 });
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.from("key_reset_requests").update({ status: "expired" }).eq("id", id).eq("status", "pending");
    return NextResponse.json({ error: "Yêu cầu đã hết hạn." }, { status: 409 });
  }
  // Owner approving their own request must confirm again. Prevents an accidental self-approval.
  if (row.requester_user_id === reviewerId && body.confirm_self !== true) {
    return NextResponse.json({ error: "Đây là yêu cầu do chính bạn gửi. Xác nhận lại để duyệt.", code: "confirm_self" }, { status: 409 });
  }

  // Claim first. Only one caller can move pending -> processing, so a double click cannot reset twice.
  const { data: claimed } = await db.from("key_reset_requests")
    .update({ status: "processing", processed_by: reviewerId }).eq("id", id).eq("status", "pending").select("id").maybeSingle();
  if (!claimed) return NextResponse.json({ error: "Yêu cầu đang được xử lý bởi người khác." }, { status: 409 });

  const fail = async (message: string) => {
    await db.from("key_reset_requests").update({ status: "failed", processed_at: new Date().toISOString(), failure_reason: message }).eq("id", id);
    await notifyRequester(db, row as Row, "failed", null);
    await audit(db, reviewerId, "reset_key.failed", "critical", `Reset key thất bại: ${row.request_id}`, { request_id: row.request_id, reason: message });
    return NextResponse.json({ error: message, status: "failed" }, { status: 500 });
  };

  if (!row.license_id) return fail("Key không còn tồn tại.");
  const { data: license } = await db.from("license_keys").select("id,status").eq("id", row.license_id).maybeSingle();
  if (!license) return fail("Key không còn tồn tại.");
  if (license.status !== "active") return fail("Key không còn hoạt động.");

  // Same mechanism as /api/devices/revoke-all: marks devices revoked, deletes nothing.
  const { data: revoked, error: revokeError } = await db.from("license_devices")
    .update({ revoked: true, revoked_at: now }).eq("license_id", row.license_id).eq("revoked", false).select("id");
  if (revokeError) return fail("Lỗi cơ sở dữ liệu khi reset thiết bị. Yêu cầu chưa hoàn tất.");

  const revokedCount = revoked?.length ?? 0;
  await db.from("key_reset_requests").update({ status: "completed", processed_at: now, revoked_device_count: revokedCount }).eq("id", id);
  await notifyRequester(db, row as Row, "completed", `Đã thu hồi ${revokedCount} thiết bị.`);
  await audit(db, reviewerId, "reset_key.completed", "info", `Đã reset key: ${row.request_id}`, {
    request_id: row.request_id, product_id: row.product_id, revoked_count: revokedCount, self_approved: row.requester_user_id === reviewerId,
  });
  return NextResponse.json({ ok: true, status: "completed", revoked_count: revokedCount });
}
