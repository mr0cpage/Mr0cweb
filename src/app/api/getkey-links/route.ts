import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { isAllowedLink4mUrl } from "@/lib/link4m";
import { canAccessProductIds } from "@/lib/product-access";

export const dynamic = "force-dynamic";
function validLink(value: string) {
  return isAllowedLink4mUrl(value, true);
}

export async function GET() {
  const gate = await requireAdmin("getkey.view");
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db
    .from("getkey_link_pool")
    .select("id,short_url,product_id,claimed_at,created_at,products(name)")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []).filter((r: any) =>
    canAccessProductIds(gate.admin!, [String(r.product_id || "")])
  ).map((r: any) => ({
    ...r, product_name: Array.isArray(r.products) ? r.products[0]?.name : r.products?.name,
    products: undefined,
  }));
  return NextResponse.json({ rows });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin("getkey.manage");
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const productId = typeof body.product_id === "string" ? body.product_id.trim().toLowerCase() : "";
  const links = Array.isArray(body.links) ? body.links.map((x: unknown) => typeof x === "string" ? x.trim() : "").filter(Boolean) : [];
  if (!/^[a-z0-9_-]{1,64}$/.test(productId) || !links.length || links.length > 1000) return NextResponse.json({ error: "Chọn sản phẩm và nhập từ 1 đến 1000 link." }, { status: 400 });
  if (links.some((x: string) => !validLink(x))) return NextResponse.json({ error: "Chỉ chấp nhận URL HTTPS Link4m hợp lệ (link4m.com, link4m.co, link4m.org hoặc link4m.net)." }, { status: 400 });
  if (new Set(links).size !== links.length) return NextResponse.json({ error: "Danh sách có link bị trùng." }, { status: 400 });
  if (!canAccessProductIds(gate.admin!, [productId])) {
    return NextResponse.json({ error: "Bạn không được giao quyền quản lý sản phẩm này." }, { status: 403 });
  }
  const db = gate.admin!.db;
  const { data: product, error: productError } = await db.from("products").select("product_id").eq("product_id", productId).maybeSingle();
  if (productError || !product) return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
  const { data: existing, error: existingError } = await db.from("getkey_link_pool").select("short_url").eq("product_id", productId).in("short_url", links);
  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 });
  const seen = new Set((existing ?? []).map((x: any) => x.short_url));
  const rows = links.filter((x: string) => !seen.has(x)).map((short_url: string) => ({ short_url, product_id: productId, created_by: gate.admin!.user.id }));
  if (rows.length) {
    const { error } = await db.from("getkey_link_pool").insert(rows);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ inserted: rows.length, skipped: seen.size });
}


export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin("getkey.manage");
  if (gate.response) return gate.response;

  const parsedBody: unknown = await request.json().catch(() => ({}));
  const body: Record<string, unknown> =
    parsedBody !== null && typeof parsedBody === "object" && !Array.isArray(parsedBody)
      ? parsedBody as Record<string, unknown>
      : {};
  const db = gate.admin!.db;

  if (body.all === true) {
    const { data: rows, error: listError } = await db
      .from("getkey_link_pool")
      .select("id,product_id");
    if (listError) return NextResponse.json({ error: listError.message }, { status: 500 });
    const ids = (rows ?? []).filter((row) =>
      canAccessProductIds(gate.admin!, [String(row.product_id || "")])
    ).map((row: { id: string }) => row.id);
    if (!ids.length) return NextResponse.json({ deleted: 0 });
    const { error } = await db.from("getkey_link_pool").delete().in("id", ids);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ deleted: ids.length });
  }

  const rawIds: unknown[] = Array.isArray(body.ids) ? body.ids : [];
  const ids: string[] = [];
  for (const value of rawIds) {
    if (typeof value === "string" && value.length > 0 && !ids.includes(value)) {
      ids.push(value);
    }
  }
  if (!ids.length) return NextResponse.json({ error: "Chưa chọn link nào để xóa." }, { status: 400 });
  if (ids.length > 1000) return NextResponse.json({ error: "Chỉ có thể xóa tối đa 1000 link mỗi lần." }, { status: 400 });

  const { data: selected, error: selectedError } = await db.from("getkey_link_pool")
    .select("id,product_id").in("id", ids);
  if (selectedError) return NextResponse.json({ error: selectedError.message }, { status: 500 });
  if ((selected ?? []).length !== ids.length || selected!.some((row) =>
    !canAccessProductIds(gate.admin!, [String(row.product_id || "")])
  )) {
    return NextResponse.json({ error: "Có link ngoài phạm vi sản phẩm được giao." }, { status: 403 });
  }
  const { data, error } = await db.from("getkey_link_pool")
    .delete().in("id", ids).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: data?.length ?? 0 });
}
