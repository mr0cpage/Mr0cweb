import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { queueWebhookEvent } from "@/lib/webhooks";
import { resolveSiteOrigin } from "@/lib/siteUrl";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
function cors(origin: string | null) {
  return { "Access-Control-Allow-Origin": origin || "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store", Vary: "Origin" };
}
export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(request.headers.get("origin")) });
}
export async function POST(request: NextRequest) {
  const headers = cors(request.headers.get("origin"));
  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`getkey:ip:${ip}`, 20, 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json({ ok: false, code: "rate_limited", message: "Yêu cầu quá nhanh. Vui lòng thử lại sau." }, { status: 429, headers: { ...headers, "Retry-After": String(ipLimit.retryAfterSeconds) } });
  }
  const body = await request.json().catch(() => ({}));
  const productId = typeof body.product_id === "string" ? body.product_id.trim().toLowerCase() : "";
  const deviceId = typeof body.device_id === "string" ? body.device_id.trim() : "";
  if (!/^[a-z0-9_-]{1,64}$/.test(productId)) return NextResponse.json({ ok: false, message: "Product ID không hợp lệ." }, { status: 400, headers });
  if (!deviceId || deviceId.length > 128) return NextResponse.json({ ok: false, code: "missing_device_id", message: "Thiếu mã thiết bị ổn định để xác thực." }, { status: 400, headers });
  const deviceLimit = checkRateLimit(`getkey:dev:${deviceId}`, 10, 60_000);
  if (!deviceLimit.allowed) {
    return NextResponse.json({ ok: false, code: "rate_limited", message: "Thiết bị gửi yêu cầu quá nhanh. Vui lòng thử lại sau." }, { status: 429, headers: { ...headers, "Retry-After": String(deviceLimit.retryAfterSeconds) } });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ ok: false, message: "Server chưa cấu hình." }, { status: 500, headers });
  const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: deviceBan, error: banError } = await db.from("global_device_bans").select("device_id").eq("device_id", deviceId).maybeSingle();
  if (banError) return NextResponse.json({ ok: false, message: "Không thể kiểm tra trạng thái thiết bị." }, { status: 500, headers });
  if (deviceBan) return NextResponse.json({ ok: false, code: "device_banned", message: "Thiết bị của bạn đã bị cấm do vi phạm" }, { status: 403, headers });
  const { getMaintenanceStatus } = await import("@/lib/maintenance");
  const maintenance = await getMaintenanceStatus(productId);
  if (maintenance.active) {
    return NextResponse.json({ ok: false, code: "maintenance", message: maintenance.message }, { status: 503, headers });
  }
  const { data, error } = await db.rpc("claim_getkey_link", { p_product_id: productId });
  if (error) {
    console.error("GetKey claim error:", error.message);
    return NextResponse.json({ ok: false, message: "Không thể lấy link lúc này." }, { status: 500, headers });
  }
  if (!data?.ok && data?.code === "daily_limit") {
    return NextResponse.json({ ok: false, code: "daily_limit", message: "Sản phẩm đã đạt giới hạn GetKey hôm nay. Vui lòng quay lại ngày mai." }, { status: 429, headers });
  }
  if (!data?.ok && data?.code === "unknown_product") {
    return NextResponse.json({ ok: false, code: "unknown_product", message: "Sản phẩm không tồn tại hoặc đã bị vô hiệu hóa." }, { status: 404, headers });
  }
  if (!data?.ok && data?.code === "empty") {
    return NextResponse.json({ ok: false, code: "empty", message: "Key Hiện Tại Đã Hết , Chờ Admin Cập Nhật Thêm Key" }, { status: 404, headers });
  }
  if (!data?.ok) return NextResponse.json({ ok: false, message: "Không thể lấy link." }, { status: 400, headers });
  await queueWebhookEvent(db, "getkey.claimed", { product_id: data.product_id });
  const { data: shortlink } = await db.from("license_shortlinks")
    .select("public_id")
    .eq("short_url", data.url)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const origin = resolveSiteOrigin(request);
  const publicId = typeof shortlink?.public_id === "string" ? shortlink.public_id.toLowerCase() : null;
  if (!publicId) {
    console.warn("[getkey] claimed pool URL has no matching license_shortlinks row for product:", data.product_id);
  }
  const trackedUrl = publicId
    ? `${origin}/api/key/${encodeURIComponent(publicId)}/go`
    : data.url;
  return NextResponse.json({ ok: true, url: trackedUrl, public_id: publicId, tracked: Boolean(publicId), product_id: data.product_id }, { status: 200, headers });
}
