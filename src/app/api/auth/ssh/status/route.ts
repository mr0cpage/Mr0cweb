import { NextResponse } from "next/server";
import { createAuthClient, createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await createAuthClient();
  const [{ data: { user }, error }, { data: { session } }] = await Promise.all([
    auth.auth.getUser(), auth.auth.getSession()
  ]);
  if (error || !user || !session) return NextResponse.json({ error: "Phiên đăng nhập đã kết thúc." }, { status: 401 });

  let sessionId = "";
  try {
    const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString("utf8"));
    sessionId = typeof claims.session_id === "string" ? claims.session_id : "";
  } catch {}
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return NextResponse.json({ error: "Bạn đang log lậu. Không có phiên SSH hợp lệ." }, { status: 403 });
  }

  const db = createServiceClient();
  const { data: row } = await db.from("manager_ssh_sessions")
    .select("session_id,revoked_at,expires_at,monitor_token_hash,last_heartbeat_at,created_at,key_fingerprint,role,device_id_hash")
    .eq("session_id", sessionId).eq("user_id", user.id).maybeSingle();

  if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Bạn đang log lậu. SSH Key hoặc phiên đã bị thu hồi." }, { status: 403 });
  }

  if (row.monitor_token_hash) {
    const now = Date.now();
    const heartbeatAt = row.last_heartbeat_at ? new Date(row.last_heartbeat_at).getTime() : 0;
    const createdAt = new Date(row.created_at).getTime();
    const expiredHeartbeat = heartbeatAt > 0 && now - heartbeatAt > 12_000;
    const monitorNeverStarted = heartbeatAt === 0 && now - createdAt > 10 * 60_000;

    if (expiredHeartbeat || monitorNeverStarted) {
      const revokedAt = new Date().toISOString();
      await db.from("manager_ssh_sessions").update({ revoked_at: revokedAt })
        .eq("session_id", sessionId).is("revoked_at", null);
      const deviceHash = row.device_id_hash || (row.key_fingerprint?.startsWith("DEVICE:") ? row.key_fingerprint.slice(7) : "");
      if (deviceHash) {
        await db.from("manager_auth_devices").update({ revoked_at: revokedAt })
          .eq("device_id_hash", deviceHash).is("revoked_at", null);
      }
      if (row.key_fingerprint && !row.key_fingerprint.startsWith("DEVICE:")) {
        await db.from("manager_ssh_keys").update({ active: false, revoked_at: revokedAt })
          .eq("user_id", user.id).eq("role", row.role).eq("fingerprint", row.key_fingerprint)
          .is("revoked_at", null);
      }
      return NextResponse.json({ error: "Bạn đang log lậu. Không nhận được tín hiệu từ SSH Key." }, { status: 403 });
    }
  }

  return NextResponse.json({ ok: true, monitoring: !!row.monitor_token_hash, heartbeat_at: row.last_heartbeat_at });
}
