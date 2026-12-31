import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { canAccessProductIds } from "@/lib/product-access";

export const dynamic = "force-dynamic";

const MAX_BULK_DELETE = 500;

// DELETE /api/keys/bulk
// body: { ids: string[] }  (1..500 License Key ids)
//
// Deletes every matching License Key with a single SQL statement (one DELETE
// ... WHERE id IN (...), so it is atomic as a statement: it either applies to
// every matching row or fails outright on a DB error — nothing is "half
// deleted"). Does not touch or replace the existing single-key
// DELETE /api/keys?id=... route. Admin-only, same guard as every other
// license route.
export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin("keys.manage");
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));

  const ids: string[] = Array.isArray(body.ids)
    ? Array.from(
        new Set(
          body.ids.filter(
            (id: unknown): id is string => typeof id === "string" && id.length > 0
          )
        )
      )
    : [];

  if (!ids.length) {
    return NextResponse.json({ error: "Chưa chọn Key nào để xóa." }, { status: 400 });
  }

  if (ids.length > MAX_BULK_DELETE) {
    return NextResponse.json(
      { error: `Chỉ có thể xóa tối đa ${MAX_BULK_DELETE} Key mỗi lần.` },
      { status: 400 }
    );
  }

  if (gate.admin!.role === "subadmin") {
    const { data: links, error: linksError } = await gate.admin!.db
      .from("license_key_products").select("license_id,product_id").in("license_id", ids);
    if (linksError) return NextResponse.json({ error: "Không thể xác minh quyền sản phẩm của các Key." }, { status: 500 });
    const grouped = new Map<string, string[]>();
    for (const link of links ?? []) {
      const list = grouped.get(link.license_id) ?? [];
      list.push(link.product_id);
      grouped.set(link.license_id, list);
    }
    const unauthorized = ids.some((id) => !canAccessProductIds(gate.admin!, grouped.get(id) ?? []));
    if (unauthorized) {
      return NextResponse.json({ error: "Danh sách có Key ngoài phạm vi sản phẩm được giao hoặc không có sản phẩm." }, { status: 403 });
    }
  }

  const { data: deleted, error } = await gate.admin!.db
    .rpc("delete_license_keys_with_getkey_links", { p_license_ids: ids });

  if (error) {
    return NextResponse.json(
      { error: error.message, success_count: 0, failed_count: ids.length },
      { status: 500 }
    );
  }

  const deletedIds = (deleted ?? []).map((row: { deleted_id: string }) => row.deleted_id);

  return NextResponse.json({
    success_count: deletedIds.length,
    failed_count: ids.length - deletedIds.length,
    deleted_ids: deletedIds,
  });
}
