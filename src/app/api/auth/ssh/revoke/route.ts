import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const token = typeof body.monitor_token === "string" ? body.monitor_token : "";
  if (token.length < 40 || token.length > 256) {
    return NextResponse.json({ error: "Bạn đang log lậu. Mã giám sát không hợp lệ." }, { status: 403 });
  }

  const db = createServiceClient();
  const tokenHash = hash(token);
  const { data: row } = await db.from("manager_ssh_sessions")
    .select("session_id,user_id,role,key_fingerprint,device_id_hash,revoked_at")
    .eq("monitor_token_hash", tokenHash).maybeSingle();

  if (!row) return NextResponse.json({ error: "Bạn đang log lậu. SSH Key cũ không còn được cấp quyền." }, { status: 403 });
  if (!row.revoked_at) {
    const revokedAt = new Date().toISOString();
    const { error } = await db.from("manager_ssh_sessions")
      .update({ revoked_at: revokedAt })
      .eq("session_id", row.session_id).eq("monitor_token_hash", tokenHash).is("revoked_at", null);
    if (error) return NextResponse.json({ error: "Không thể thu hồi phiên SSH." }, { status: 500 });

    const deviceHash = row.device_id_hash || (row.key_fingerprint?.startsWith("DEVICE:") ? row.key_fingerprint.slice(7) : "");
    if (deviceHash) {
      await db.from("manager_auth_devices").update({ revoked_at: revokedAt })
        .eq("device_id_hash", deviceHash).is("revoked_at", null);
    }
    if (row.key_fingerprint && !row.key_fingerprint.startsWith("DEVICE:")) {
      await db.from("manager_ssh_keys").update({ active: false, revoked_at: revokedAt })
        .eq("user_id", row.user_id).eq("role", row.role).eq("fingerprint", row.key_fingerprint)
        .is("revoked_at", null);
    }
  }
  return NextResponse.json({ ok: true, revoked: true });
}
