import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { queueWebhookEvent } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const gate = await requireAdmin("keys.manage");
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const licenseId = typeof body.license_id === "string" ? body.license_id : "";
  const targetProductId = typeof body.target_product_id === "string"
    ? body.target_product_id.trim().toLowerCase()
    : "";

  if (!/^[0-9a-f-]{36}$/i.test(licenseId) || !targetProductId) {
    return NextResponse.json({ error: "Thiếu hoặc sai định dạng Key / sản phẩm đích." }, { status: 400 });
  }

  const db = gate.admin!.db;
  const { data: license, error: licenseError } = await db
    .from("license_keys")
    .select("id,key,status,key_type,key_label,activated_at,expires_at")
    .eq("id", licenseId)
    .maybeSingle();

  if (licenseError || !license) {
    return NextResponse.json({ error: licenseError?.message || "Không tìm thấy Key." }, { status: 404 });
  }
  if (license.status !== "active") {
    return NextResponse.json({ error: "Chỉ có thể chuyển Key đang hoạt động." }, { status: 400 });
  }
  if (license.key_type !== "standard" || license.key_label !== "TRANSFER") {
    return NextResponse.json({ error: "Key cần có nhãn TRANSFER mới được chuyển sản phẩm." }, { status: 400 });
  }
  if (license.activated_at || (license.expires_at && new Date(license.expires_at).getTime() <= Date.now())) {
    return NextResponse.json({ error: "Chỉ chuyển được Key chưa kích hoạt và chưa hết hạn." }, { status: 400 });
  }

  const [{ data: currentLinks, error: linksError }, { count: deviceCount, error: deviceError }] = await Promise.all([
    db.from("license_key_products").select("product_id").eq("license_id", licenseId),
    db.from("license_devices").select("id", { count: "exact", head: true }).eq("license_id", licenseId).eq("revoked", false),
  ]);

  if (linksError || deviceError) {
    return NextResponse.json({ error: linksError?.message || deviceError?.message || "Không kiểm tra được Key." }, { status: 500 });
  }
  if ((deviceCount ?? 0) > 0) {
    return NextResponse.json({ error: "Key đã gắn thiết bị nên không thể chuyển sản phẩm." }, { status: 400 });
  }

  const fromProductIds = (currentLinks || []).map((row) => row.product_id);
  if (!fromProductIds.length || (fromProductIds.length === 1 && fromProductIds[0] === targetProductId)) {
    return NextResponse.json({ error: "Sản phẩm đích phải khác sản phẩm hiện tại." }, { status: 400 });
  }

  const { data: product, error: productError } = await db
    .from("products")
    .select("product_id,is_active")
    .eq("product_id", targetProductId)
    .maybeSingle();

  if (productError || !product || !product.is_active) {
    return NextResponse.json({ error: "Sản phẩm đích không tồn tại hoặc đang tắt." }, { status: 400 });
  }

  const { error: deleteError } = await db
    .from("license_key_products")
    .delete()
    .eq("license_id", licenseId);
  if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 });

  const { error: insertError } = await db
    .from("license_key_products")
    .insert({ license_id: licenseId, product_id: targetProductId });

  if (insertError) {
    await db.from("license_key_products").insert(fromProductIds.map((product_id) => ({ license_id: licenseId, product_id })));
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const { error: auditError } = await db.from("license_key_transfers").insert({
    license_id: licenseId,
    from_product_ids: fromProductIds,
    to_product_ids: [targetProductId],
    actor_id: gate.admin!.user.id,
  });

  if (auditError) {
    await db.from("license_key_products").delete().eq("license_id", licenseId);
    await db.from("license_key_products").insert(fromProductIds.map((product_id) => ({ license_id: licenseId, product_id })));
    return NextResponse.json({ error: auditError.message }, { status: 500 });
  }

  await queueWebhookEvent(db, "license.transferred", {
    license_id: licenseId,
    from_product_ids: fromProductIds,
    to_product_ids: [targetProductId],
  });

  return NextResponse.json({ ok: true, message: "Đã chuyển sản phẩm cho Key.", from_product_ids: fromProductIds, to_product_id: targetProductId });
}
