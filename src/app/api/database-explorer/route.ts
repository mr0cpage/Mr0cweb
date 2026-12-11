import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db.rpc("mroc_database_overview");
  if (error) {
    console.error("[MR0C DB Explorer] overview failed:", error.code || error.name || "unknown");
    return NextResponse.json({ error: "Không đọc được cấu trúc database. Kiểm tra migration 030 đã được áp dụng chưa." }, { status: 503 });
  }
  return NextResponse.json(data);
}
