import { createHash, randomBytes } from "crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createAuthClient, createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const grantToken = typeof body.grant_token === "string" ? body.grant_token : "";
  if (!/^\d{8}$/.test(grantToken) && (grantToken.length < 32 || grantToken.length > 256)) {
    return NextResponse.json({ error: "Mã hoàn tất SSH không hợp lệ." }, { status: 400 });
  }

  const accessToken = typeof body.access_token === "string" ? body.access_token : "";
  let user = null as Awaited<ReturnType<ReturnType<typeof createSupabaseClient>["auth"]["getUser"]>>["data"]["user"];
  let accessTokenForClaims = accessToken;

  if (accessToken) {
    // Verify the freshly-issued browser token directly. This avoids depending on
    // the SSR cookie being visible to this immediately-following route request.
    const tokenClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { data, error } = await tokenClient.auth.getUser(accessToken);
    if (error || !data.user) {
      return NextResponse.json({ error: "Access Token Supabase không hợp lệ. Hãy đăng nhập lại." }, { status: 401 });
    }
    user = data.user;
  } else {
    // Keep compatibility with existing SSH clients that establish the SSR cookie.
    const auth = await createAuthClient();
    const [{ data: userData, error: userError }, { data: sessionData, error: sessionError }] = await Promise.all([
      auth.auth.getUser(), auth.auth.getSession()
    ]);
    if (userError || sessionError || !userData.user || !sessionData.session) {
      return NextResponse.json({ error: "Phiên Supabase chưa được thiết lập. Hãy đăng nhập lại." }, { status: 401 });
    }
    user = userData.user;
    accessTokenForClaims = sessionData.session.access_token;
  }

  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(accessTokenForClaims.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return NextResponse.json({ error: "Không đọc được thông tin phiên đăng nhập." }, { status: 401 });
  }
  if (!user) return NextResponse.json({ error: "Không xác định được tài khoản Supabase." }, { status: 401 });
  const sessionId = typeof claims.session_id === "string" ? claims.session_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return NextResponse.json({ error: "Phiên đăng nhập không có mã session hợp lệ." }, { status: 401 });
  }

  const db = createServiceClient();
  const tokenHash = createHash("sha256").update(grantToken).digest("hex");
  const { data: grant, error: grantError } = await db.from("manager_ssh_login_grants")
    .select("id,user_id,role,key_fingerprint,device_id_hash,monitor_token_hash,expires_at,used_at").eq("token_hash", tokenHash).maybeSingle();
  if (grantError || !grant || grant.used_at || grant.user_id !== user.id || new Date(grant.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Mã hoàn tất SSH đã hết hạn hoặc không khớp tài khoản." }, { status: 403 });
  }
  if (!grant.key_fingerprint.startsWith("DEVICE:")) {
    const { data: activeKey } = await db.from("manager_ssh_keys").select("id")
      .eq("user_id", grant.user_id).eq("role", grant.role).eq("fingerprint", grant.key_fingerprint)
      .eq("active", true).is("revoked_at", null).maybeSingle();
    if (!activeKey) return NextResponse.json({ error: "Bạn đang log lậu. SSH Key đã bị thu hồi." }, { status: 403 });
  }

  const expectedRole = grant.role === "server" ? "admin" : "admin_owner";
  if (grant.role === "owner") {
    const { data: owner, error: ownerError } = await db.from("manager_owner_accounts")
      .select("user_id,active").eq("user_id", user.id).eq("active", true).maybeSingle();
    if (ownerError || !owner) return NextResponse.json({ error: "Owner đã bị khóa hoặc không còn quyền đăng nhập." }, { status: 403 });
  }
  if (user.app_metadata?.role !== expectedRole) {
    return NextResponse.json({ error: "Vai trò tài khoản không khớp với SSH challenge." }, { status: 403 });
  }

  const { data: consumed, error: consumeError } = await db.from("manager_ssh_login_grants")
    .update({ used_at: new Date().toISOString() }).eq("id", grant.id).is("used_at", null)
    .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (consumeError || !consumed) return NextResponse.json({ error: "Mã hoàn tất SSH đã được sử dụng." }, { status: 409 });

  const monitorToken = grant.monitor_token_hash ? "" : randomBytes(32).toString("base64url");
  const monitorTokenHash = grant.monitor_token_hash || createHash("sha256").update(monitorToken).digest("hex");
  const { error: sessionInsertError } = await db.from("manager_ssh_sessions").insert({
    session_id: sessionId, user_id: user.id, role: grant.role, key_fingerprint: grant.key_fingerprint, device_id_hash: grant.device_id_hash || null,
    monitor_token_hash: monitorTokenHash, last_heartbeat_at: null,
    expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString()
  });
  if (sessionInsertError) return NextResponse.json({ error: "Không thể kích hoạt phiên SSH." }, { status: 500 });
  return NextResponse.json({ ok: true, ...(monitorToken ? { monitor_token: monitorToken } : {}) });
}
