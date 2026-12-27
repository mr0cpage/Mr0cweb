import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { audit, clientIp, createResetRequest, ipHashOf, maskKey, notifyAdmins, sendTemplatedMail, varsFor } from "@/lib/resetKeyService";
import { isEmail } from "@/lib/resetKeyTemplates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every valid-shaped request returns the same answer. This stops callers from learning
// whether a key exists, belongs to a product, or already has an open request.
const GENERIC = {
  ok: true,
  message: "Nếu key và sản phẩm hợp lệ, yêu cầu đã được gửi tới Chủ SV để xem xét. Nếu bạn nhập Gmail, thông báo sẽ được gửi về đó.",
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
  const { count: attempts } = await db.from("reset_key_attempts").select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).gte("created_at", hourAgo);
  if ((attempts || 0) >= 10) {
    return NextResponse.json({ error: "Bạn đã thử quá nhiều lần. Thử lại sau 1 giờ." }, { status: 429 });
  }
  await db.from("reset_key_attempts").insert({ ip_hash: ipHash });

  const key = typeof body.license_key === "string" ? body.license_key.trim() : "";
  const productId = typeof body.product_id === "string" ? body.product_id.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key) || !/^[a-z0-9._-]{1,64}$/i.test(productId)
    || reason.length < 10 || reason.length > 500 || (email && !isEmail(email))) {
    return NextResponse.json({ error: "Key, sản phẩm, lý do hoặc Gmail không hợp lệ." }, { status: 400 });
  }

  const { data: license } = await db.from("license_keys").select("id,key,status").eq("key", key).maybeSingle();
  if (!license || license.status !== "active") return NextResponse.json(GENERIC);

  const { data: link } = await db.from("license_key_products").select("product_id")
    .eq("license_id", license.id).eq("product_id", productId).maybeSingle();
  if (!link) return NextResponse.json(GENERIC);

  const { data: product } = await db.from("products").select("is_active").eq("product_id", productId).maybeSingle();
  if (!product?.is_active) return NextResponse.json(GENERIC);

  const { data: row, error } = await createResetRequest(db, {
    licenseId: license.id, keyMasked: maskKey(key), productId,
    requesterRole: "user", requesterUserId: null, requesterName: "Khách hàng",
    requesterEmail: email || null, reason, ipHash,
  });
  if (error?.code === "23505") return NextResponse.json(GENERIC); // already open for this key and product
  if (error || !row) return NextResponse.json({ error: "Không tạo được yêu cầu. Thử lại sau." }, { status: 500 });

  await notifyAdmins(db, { ...row, id: row.id });
  if (email) {
    await sendTemplatedMail(db, { to: email, template: "user", vars: varsFor(row), requestRowId: row.id });
  }
  await audit(db, null, "reset_key.requested", "info", `Yêu cầu reset key mới: ${row.request_id}`, {
    request_id: row.request_id, product_id: productId, requester_role: "user", key_masked: maskKey(key),
  });
  return NextResponse.json(GENERIC);
}
