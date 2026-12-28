import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { canAccessProductIds } from "@/lib/product-access";

export const dynamic = "force-dynamic";

// POST /api/devices/revoke-all  { license_id }
// Revokes every NON-revoked device currently registered on one License.
// Does not delete rows, does not touch the License itself, does not affect
// devices on any other License.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin("devices.manage");
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const licenseId = typeof body.license_id === "string" ? body.license_id : "";

  if (!licenseId || !/^[0-9a-f-]{36}$/i.test(licenseId)) {
    return NextResponse.json({ error: "Thiếu hoặc sai định dạng license_id." }, { status: 400 });
  }

  const { data: license, error: licErr } = await gate.admin!.db
    .from("license_keys")
    .select("id")
    .eq("id", licenseId)
    .single();

  if (licErr || !license) {
    return NextResponse.json(
      { error: "Không tìm thấy license." },
      { status: 404 }
    );
  }
  if (gate.admin!.role === "subadmin") {
    const { data: links, error: linksError } = await gate.admin!.db
      .from("license_key_products").select("product_id").eq("license_id", licenseId);
    if (linksError) return NextResponse.json({ error: "Không thể xác minh quyền sản phẩm của License." }, { status: 500 });
    if (!canAccessProductIds(gate.admin!, (links ?? []).map((row) => row.product_id as string))) {
      return NextResponse.json({ error: "Bạn không được giao quyền quản lý License này." }, { status: 403 });
    }
  }

  const { data, error } = await gate.admin!.db
    .from("license_devices")
    .update({ revoked: true, revoked_at: new Date().toISOString() })
    .eq("license_id", licenseId)
    .eq("revoked", false)
    .select("id");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, revoked_count: data?.length ?? 0 });
}
