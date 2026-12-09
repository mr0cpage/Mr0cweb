import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";
function makeKey() {
  const raw = randomBytes(18).toString("hex").toUpperCase();
  return `MR0C-${raw.slice(0,6)}-${raw.slice(6,12)}-${raw.slice(12,18)}`;
}
export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db.from("license_keys").select("*").order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ keys: data });
}
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const days = body.days === "forever" ? null : Number(body.days);
  const deviceLimit = Number(body.device_limit);
  if (!Number.isInteger(deviceLimit) || deviceLimit < 1 || deviceLimit > 100) {
    return NextResponse.json({ error: "Giới hạn thiết bị phải từ 1 đến 100." }, { status: 400 });
  }
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 36500)) {
    return NextResponse.json({ error: "Thời hạn không hợp lệ." }, { status: 400 });
  }
  const key = makeKey();
  const expiresAt = days === null ? null : new Date(Date.now() + days * 86400000).toISOString();
  const { data, error } = await gate.admin!.db.from("license_keys").insert({
    key, product: body.product === "extension" ? "extension" : body.product === "website" ? "website" : "both",
    status: "active", device_limit: deviceLimit, expires_at: expiresAt, created_by: gate.admin!.user.id
  }).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ key: data }, { status: 201 });
}
export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  if (!body.id || !["active", "revoked"].includes(body.status)) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  const { data, error } = await gate.admin!.db.from("license_keys").update({ status: body.status }).eq("id", body.id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ key: data });
}
export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Thiếu ID." }, { status: 400 });
  const { error } = await gate.admin!.db.from("license_keys").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
