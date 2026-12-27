import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public list of active product names for the Reset Key form. Returns only id and name.
export async function GET() {
  const db = createServiceClient();
  const { data, error } = await db.from("products").select("product_id,name").eq("is_active", true).order("name", { ascending: true });
  if (error) return NextResponse.json({ error: "Không tải được danh sách sản phẩm." }, { status: 500 });
  return NextResponse.json({ products: data ?? [] });
}
