import { NextResponse } from "next/server";
import { createAuthClient, createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST() {
  const supabase = await createAuthClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) {
    try {
      const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString("utf8"));
      const sessionId = typeof claims.session_id === "string" ? claims.session_id : "";
      if (sessionId) {
        const db = createServiceClient();
        await db.from("manager_ssh_sessions").update({ revoked_at: new Date().toISOString() })
          .eq("session_id", sessionId).is("revoked_at", null);
      }
    } catch {}
  }
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
