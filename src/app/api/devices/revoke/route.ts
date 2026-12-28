import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

// POST /api/devices/revoke  { id: license_devices.id }
// Toggles a global ban for the stable device_id, across every License and product.
// The ban record is separate from license rows; legacy revoked flags are mirrored
// only so older validation paths also reject the same device.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin("devices.manage");
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";

  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Thiếu hoặc sai định dạng ID thiết bị." }, { status: 400 });

  const db = gate.admin!.db;
  const { data: device, error: fetchError } = await db
    .from("license_devices")
    .select("id,device_id,device_name")
    .eq("id", id)
    .single();
  if (fetchError || !device) return NextResponse.json({ error: "Không tìm thấy thiết bị." }, { status: 404 });
  // This endpoint creates/removes a global device ban affecting every product.
  // Product-scoped Modders must not be able to change a cross-product ban.
  if (gate.admin!.role === "subadmin") {
    return NextResponse.json({ error: "Chỉ Server Owner mới được cấm hoặc bỏ cấm thiết bị toàn hệ thống." }, { status: 403 });
  }

  const { data: existingBan, error: banLookupError } = await db
    .from("global_device_bans")
    .select("device_id")
    .eq("device_id", device.device_id)
    .maybeSingle();
  if (banLookupError) return NextResponse.json({ error: banLookupError.message }, { status: 500 });

  if (existingBan) {
    const { error: clearError } = await db.from("license_devices").update({ revoked: false, revoked_at: null }).eq("device_id", device.device_id);
    if (clearError) return NextResponse.json({ error: clearError.message }, { status: 500 });
    const { error: deleteError } = await db.from("global_device_bans").delete().eq("device_id", device.device_id);
    if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 });
    await db.from("admin_activity_logs").insert({ action: "device_unbanned", entity_type: "device", entity_id: device.device_id, summary: "Bỏ cấm thiết bị toàn hệ thống: " + device.device_id, actor_id: gate.admin!.user.id });
    return NextResponse.json({ ok: true, banned: false, device_id: device.device_id });
  }

  const { error: insertError } = await db.from("global_device_bans").insert({
    device_id: device.device_id,
    device_name: device.device_name,
    reason: "Thiết bị của bạn đã bị cấm do vi phạm",
    created_by: gate.admin!.user.id,
  });
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });
  const { error: markError } = await db.from("license_devices").update({ revoked: true, revoked_at: new Date().toISOString() }).eq("device_id", device.device_id);
  if (markError) return NextResponse.json({ error: markError.message }, { status: 500 });
  await db.from("admin_activity_logs").insert({ action: "device_banned", entity_type: "device", entity_id: device.device_id, summary: "Cấm thiết bị toàn hệ thống: " + device.device_id, actor_id: gate.admin!.user.id });
  return NextResponse.json({ ok: true, banned: true, device_id: device.device_id });
}
