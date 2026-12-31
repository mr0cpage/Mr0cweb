import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { getMaintenanceStatus } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

// Public, read-only integration profile. Never returns secrets or private product settings.
export async function GET(_request: NextRequest, context: { params: Promise<{ productId: string }> }) {
  const { productId: raw } = await context.params;
  const productId = String(raw || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,64}$/.test(productId)) {
    return NextResponse.json({ error: "Product ID không hợp lệ." }, { status: 400 });
  }

  const db = createServiceClient();
  const { data: product, error: productError } = await db
    .from("products")
    .select("product_id,name,description,current_version,is_active")
    .eq("product_id", productId)
    .maybeSingle();

  if (productError) return NextResponse.json({ error: "Không thể tải hồ sơ sản phẩm." }, { status: 500 });
  if (!product || !product.is_active) return NextResponse.json({ error: "Sản phẩm không tồn tại hoặc đã bị tắt." }, { status: 404 });

  const [{ data: flags, error: flagsError }, { data: release, error: releaseError }, maintenance] = await Promise.all([
    db.from("product_feature_flags").select("flag_key,label,is_enabled,updated_at").eq("product_id", productId),
    db.from("product_releases").select("version,title,notes,min_supported_version,released_at").eq("product_id", productId).eq("is_latest", true).maybeSingle(),
    getMaintenanceStatus(productId),
  ]);

  if (flagsError || releaseError) return NextResponse.json({ error: "Không thể tải cấu hình tích hợp." }, { status: 500 });

  return NextResponse.json({
    product: { product_id: product.product_id, name: product.name, description: product.description, current_version: product.current_version },
    features: Object.fromEntries((flags || []).map((flag) => [flag.flag_key, Boolean(flag.is_enabled)])),
    release: release || null,
    maintenance: { active: maintenance.active, message: maintenance.active ? maintenance.message : null },
    generated_at: new Date().toISOString(),
  }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } });
}
