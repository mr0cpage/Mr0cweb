import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { requireAdmin } from "@/lib/admin";
import { canAccessProductIds } from "@/lib/product-access";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

async function getProduct(db: any, id: string) {
  return db.from("products").select("id,product_id,name").eq("id", id).maybeSingle();
}

export async function GET(_request: NextRequest, context: Context) {
  const gate = await requireAdmin("products.view");
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const { data: product, error } = await getProduct(gate.admin!.db, id);
  if (error) return NextResponse.json({ error: "Không thể tải sản phẩm." }, { status: 500 });
  if (!product) return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
  if (!canAccessProductIds(gate.admin!, [product.product_id])) return NextResponse.json({ error: "Bạn không được quản lý sản phẩm này." }, { status: 403 });

  const { data: links, error: linksError } = await gate.admin!.db
    .from("manager_product_api_links")
    .select("id,product_id,token_prefix,status,created_at,revoked_at,last_used_at")
    .eq("product_id", product.product_id)
    .order("created_at", { ascending: false })
    .limit(10);
  if (linksError) return NextResponse.json({ error: "Không thể tải API Link." }, { status: 500 });
  return NextResponse.json({ product, links: links || [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, context: Context) {
  const gate = await requireAdmin("products.manage");
  if (gate.response) return gate.response;
  if (gate.admin!.role === "subadmin") return NextResponse.json({ error: "Chỉ Owner mới được tạo API sản phẩm." }, { status: 403 });

  const { id } = await context.params;
  const { data: product, error } = await getProduct(gate.admin!.db, id);
  if (error) return NextResponse.json({ error: "Không thể xác minh sản phẩm." }, { status: 500 });
  if (!product) return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
  if (!canAccessProductIds(gate.admin!, [product.product_id])) return NextResponse.json({ error: "Bạn không được quản lý sản phẩm này." }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  if (body.rotate === true) {
    const { error: revokeError } = await gate.admin!.db
      .from("manager_product_api_links")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("product_id", product.product_id)
      .eq("status", "active");
    if (revokeError) return NextResponse.json({ error: "Không thể thu hồi API Link cũ." }, { status: 500 });
  } else {
    const { data: active, error: activeError } = await gate.admin!.db
      .from("manager_product_api_links").select("id").eq("product_id", product.product_id).eq("status", "active").limit(1);
    if (activeError) return NextResponse.json({ error: "Không thể kiểm tra API Link hiện tại." }, { status: 500 });
    if (active?.length) return NextResponse.json({ error: "Sản phẩm đã có API Link hoạt động. Hãy thu hồi hoặc tạo lại API Link." }, { status: 409 });
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: link, error: insertError } = await gate.admin!.db
    .from("manager_product_api_links")
    .insert({
      product_id: product.product_id,
      token_hash: tokenHash,
      token_prefix: token.slice(0, 8),
      status: "active",
      created_by: gate.admin!.user.id,
    })
    .select("id,product_id,token_prefix,status,created_at")
    .single();
  if (insertError) return NextResponse.json({ error: "Không thể tạo API Link." }, { status: 500 });

  return NextResponse.json({
    link,
    token,
    api_link: "https://svmanager.indevs.in/main/api/" + token,
    warning: "Token chỉ hiển thị một lần. Hãy lưu ở nơi an toàn.",
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_request: NextRequest, context: Context) {
  const gate = await requireAdmin("products.manage");
  if (gate.response) return gate.response;
  if (gate.admin!.role === "subadmin") return NextResponse.json({ error: "Chỉ Owner mới được thu hồi API Link." }, { status: 403 });

  const { id } = await context.params;
  const { data: product, error } = await getProduct(gate.admin!.db, id);
  if (error) return NextResponse.json({ error: "Không thể xác minh sản phẩm." }, { status: 500 });
  if (!product) return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
  if (!canAccessProductIds(gate.admin!, [product.product_id])) return NextResponse.json({ error: "Bạn không được quản lý sản phẩm này." }, { status: 403 });

  const { data, error: revokeError } = await gate.admin!.db
    .from("manager_product_api_links")
    .update({ status: "revoked", revoked_at: new Date().toISOString() })
    .eq("product_id", product.product_id)
    .eq("status", "active")
    .select("id");
  if (revokeError) return NextResponse.json({ error: "Không thể thu hồi API Link." }, { status: 500 });
  return NextResponse.json({ ok: true, revoked: data?.length || 0 });
}
