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
  const { data: row, error } = await db.from("manager_ssh_sessions")
    .select("session_id,revoked_at,expires_at")
    .eq("monitor_token_hash", tokenHash).maybeSingle();

  if (!row) {
    const { data: pending } = await db.from("manager_ssh_login_grants").select("id")
      .eq("monitor_token_hash", tokenHash).is("used_at", null)
      .gt("expires_at", new Date().toISOString()).maybeSingle();
    if (pending) return NextResponse.json({ pending: true, message: "Đang chờ xác nhận đăng nhập trên website." }, { status: 202 });
    return NextResponse.json({ error: "Bạn đang log lậu. SSH Key hoặc phiên đã bị thu hồi." }, { status: 403 });
  }
  if (error || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Bạn đang log lậu. SSH Key hoặc phiên đã bị thu hồi." }, { status: 403 });
  }

  const { data: updated, error: updateError } = await db.from("manager_ssh_sessions")
    .update({ last_heartbeat_at: new Date().toISOString() })
    .eq("session_id", row.session_id).eq("monitor_token_hash", tokenHash)
    .is("revoked_at", null).gt("expires_at", new Date().toISOString())
    .select("session_id").maybeSingle();

  if (updateError || !updated) {
    return NextResponse.json({ error: "Bạn đang log lậu. Phiên không còn hợp lệ." }, { status: 403 });
  }
  return NextResponse.json({ ok: true, heartbeat_at: new Date().toISOString() });
}
