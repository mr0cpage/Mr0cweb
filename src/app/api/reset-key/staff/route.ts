import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { audit, createResetRequest, maskKey, notifyAdmins } from "@/lib/resetKeyService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

// Owner or Modder submits a reset for a license they manage. Requires devices.manage.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin("devices.manage");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const body = await request.json().catch(() => ({}));
  const licenseId = typeof body.license_id === "string" ? body.license_id : "";
  const productId = typeof body.product_id === "string" ? body.product_id.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!UUID.test(licenseId) || !/^[a-z0-9._-]{1,64}$/i.test(productId) || reason.length < 10 || reason.length > 500) {
    return NextResponse.json({ error: "Thông tin yêu cầu không hợp lệ." }, { status: 400 });
  }

  const { data: license } = await db.from("license_keys").select("id,key").eq("id", licenseId).maybeSingle();
  if (!license) return NextResponse.json({ error: "Không tìm thấy key." }, { status: 404 });
  const { data: link } = await db.from("license_key_products").select("product_id")
    .eq("license_id", licenseId).eq("product_id", productId).maybeSingle();
  if (!link) return NextResponse.json({ error: "Key không thuộc sản phẩm này." }, { status: 400 });

  const role = gate.admin!.role === "subadmin" ? "modder" : "owner";
  const profile = gate.admin!.profile as { display_name?: string; username?: string } | null;
  const name = profile?.display_name || profile?.username || gate.admin!.user.email || "Quản trị viên";

  const { data: row, error } = await createResetRequest(db, {
    licenseId, keyMasked: maskKey(license.key), productId,
    requesterRole: role, requesterUserId: gate.admin!.user.id,
    requesterName: name, requesterEmail: gate.admin!.user.email ?? null, reason, ipHash: null,
  });
  if (error?.code === "23505") return NextResponse.json({ error: "Đã có yêu cầu đang chờ cho key và sản phẩm này." }, { status: 409 });
  if (error || !row) return NextResponse.json({ error: "Không tạo được yêu cầu." }, { status: 500 });

  const notified = await notifyAdmins(db, { ...row, id: row.id });
  await audit(db, gate.admin!.user.id, "reset_key.requested", "info", `Yêu cầu reset key mới: ${row.request_id}`, {
    request_id: row.request_id, product_id: productId, requester_role: role,
  });
  return NextResponse.json({ ok: true, request_id: row.request_id, notified }, { status: 201 });
}
