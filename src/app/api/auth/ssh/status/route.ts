import { NextResponse } from "next/server";
import { createAuthClient, createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await createAuthClient();
  const [{ data: { user }, error }, { data: { session } }] = await Promise.all([
    auth.auth.getUser(), auth.auth.getSession()
  ]);
  if (error || !user || !session) {
    return NextResponse.json({ error: "Phiên đăng nhập đã kết thúc." }, { status: 401 });
  }

  let sessionId = "";
  try {
    const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString("utf8"));
    sessionId = typeof claims.session_id === "string" ? claims.session_id : "";
  } catch {}
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return NextResponse.json({ error: "Phiên đăng nhập không có mã SSH hợp lệ." }, { status: 403 });
  }

  const db = createServiceClient();
  const { data: row, error: rowError } = await db.from("manager_ssh_sessions")
    .select("session_id,revoked_at,expires_at,key_fingerprint,role,device_id_hash")
    .eq("session_id", sessionId).eq("user_id", user.id).maybeSingle();

  if (rowError || !row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "SSH session không tồn tại, đã hết hạn hoặc bị thu hồi." }, { status: 403 });
  }

  // Keep an existing browser login valid when the Termux heartbeat process is
  // not running. Re-check the enrolled SSH key and device on every status poll,
  // so explicit key/device revocation still ends the session immediately.
  const { data: activeKey, error: keyError } = await db.from("manager_ssh_keys")
    .select("id").eq("user_id", user.id).eq("role", row.role)
    .eq("fingerprint", row.key_fingerprint).eq("active", true)
    .is("revoked_at", null).maybeSingle();

  if (keyError || !activeKey) {
    await db.from("manager_ssh_sessions").update({ revoked_at: new Date().toISOString() })
      .eq("session_id", sessionId).is("revoked_at", null);
    return NextResponse.json({ error: "SSH Key đã bị vô hiệu hóa hoặc thu hồi." }, { status: 403 });
  }

  const { data: activeDevice, error: deviceError } = await db.from("manager_auth_devices")
    .select("id").eq("user_id", user.id).eq("role", row.role)
    .eq("device_id_hash", row.device_id_hash).is("revoked_at", null).maybeSingle();

  if (deviceError || !activeDevice) {
    await db.from("manager_ssh_sessions").update({ revoked_at: new Date().toISOString() })
      .eq("session_id", sessionId).is("revoked_at", null);
    return NextResponse.json({ error: "Device ID đã bị thu hồi hoặc không còn hợp lệ." }, { status: 403 });
  }

  return NextResponse.json({ ok: true, monitoring: false });
}
