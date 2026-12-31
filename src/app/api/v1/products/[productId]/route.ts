import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";
import { getMaintenanceStatus } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ productId: string }> }) {
  const raw = request.headers.get("x-api-key") || request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!raw || raw.length > 256) return NextResponse.json({ error: "Thiếu API Key." }, { status: 401 });
  const productId = String((await context.params).productId || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,64}$/.test(productId)) return NextResponse.json({ error: "Product ID không hợp lệ." }, { status: 400 });
  const db = createServiceClient();
  const hash = createHash("sha256").update(raw).digest("hex");
  const { data: auth, error: authError } = await db.rpc("consume_api_access_key", { p_key_hash: hash });
  if (authError) return NextResponse.json({ error: "Không thể xác thực API Key." }, { status: 500 });
  if (!auth?.ok) return NextResponse.json({ error: auth?.code === "rate_limited" ? "Vượt giới hạn yêu cầu." : "API Key không hợp lệ hoặc đã hết hạn." }, {
    status: auth?.code === "rate_limited" ? 429 : 401,
    headers: auth?.code === "rate_limited" ? { "Retry-After": "60", "X-RateLimit-Limit": String(auth.rate_limit || 0), "X-RateLimit-Remaining": "0" } : {},
  });
  const scopes: string[] = Array.isArray(auth.scopes) ? auth.scopes : [];
  if (!scopes.includes("*") && !scopes.includes("products:read")) return NextResponse.json({ error: "API Key không có quyền products:read." }, { status: 403 });
  const { data: product, error } = await db.from("products").select("product_id,name,description,current_version,is_active").eq("product_id", productId).maybeSingle();
  if (error) return NextResponse.json({ error: "Không thể tải sản phẩm." }, { status: 500 });
  if (!product || !product.is_active) return NextResponse.json({ error: "Sản phẩm không tồn tại hoặc đã tắt." }, { status: 404 });
  const [{ data: flags }, { data: release }, maintenance] = await Promise.all([
    db.from("product_feature_flags").select("flag_key,is_enabled").eq("product_id", productId),
    db.from("product_releases").select("version,title,notes,min_supported_version,released_at").eq("product_id", productId).eq("is_latest", true).maybeSingle(),
    getMaintenanceStatus(productId),
  ]);
  return NextResponse.json({
    product: { product_id: product.product_id, name: product.name, description: product.description, current_version: product.current_version },
    features: Object.fromEntries((flags || []).map((f: any) => [f.flag_key, Boolean(f.is_enabled)])),
    release: release || null,
    maintenance: { active: maintenance.active, message: maintenance.active ? maintenance.message : null },
  }, { headers: { "Cache-Control": "no-store", "X-RateLimit-Limit": String(auth.rate_limit), "X-RateLimit-Remaining": String(auth.remaining) } });
}
