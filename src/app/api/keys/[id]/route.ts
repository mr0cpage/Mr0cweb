import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const updates: Record<string, unknown> = {};
  if (body.device_limit !== undefined) {
    const limit = Number(body.device_limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return NextResponse.json({ error: "Giới hạn phải từ 1 đến 100." }, { status: 400 });
    updates.device_limit = limit;
  }
  if (body.days !== undefined) {
    if (body.days === "forever") updates.expires_at = null;
    else {
      const days = Number(body.days);
      if (!Number.isInteger(days) || days < 1 || days > 36500) return NextResponse.json({ error: "Thời hạn không hợp lệ." }, { status: 400 });
      updates.expires_at = new Date(Date.now() + days * 86400000).toISOString();
    }
  }
  if (!Object.keys(updates).length) return NextResponse.json({ error: "Không có thay đổi." }, { status: 400 });
  const { data, error } = await gate.admin!.db.from("license_keys").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ key: data });
}
