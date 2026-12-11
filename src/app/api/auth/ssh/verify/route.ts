import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { verifySshSignature } from "@/lib/ssh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
  const signature = typeof body.signature === "string" ? body.signature : "";
  if (!/^[a-f0-9]{32}$/.test(challengeId) || !signature || signature.length > 512) {
    return NextResponse.json({ error: "Dữ liệu xác thực không hợp lệ." }, { status: 400 });
  }

  const db = createServiceClient();
  const { data: row, error } = await db.from("manager_ssh_challenges")
    .select("id,role,user_id,challenge,expires_at,used_at")
    .eq("id", challengeId).maybeSingle();
  if (error || !row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Challenge đã hết hạn hoặc đã được sử dụng. Hãy thử lại." }, { status: 410 });
  }

  let publicKey = "";
  let email = "";
  let authUserId: string | null = null;
  if (row.role === "server") {
    publicKey = process.env.MR0C_ROOT_SSH_PUBLIC_KEY || "";
    email = process.env.MR0C_ROOT_AUTH_EMAIL || "";
    if (!publicKey || !email) return NextResponse.json({ error: "Chủ server chưa cấu hình SSH key chính." }, { status: 503 });
    const { data: users, error: usersError } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersError) return NextResponse.json({ error: "Không xác minh được tài khoản Chủ server." }, { status: 500 });
    const root = users.users.find((u) => u.email?.toLowerCase() === email.toLowerCase() && u.app_metadata?.role === "admin");
    if (!root) return NextResponse.json({ error: "Email Chủ server không khớp tài khoản admin đã được cấp quyền." }, { status: 403 });
    authUserId = root.id;
  } else {
    const { data: owner } = await db.from("manager_owner_accounts")
      .select("user_id,username,ssh_public_key,active")
      .eq("user_id", row.user_id).eq("active", true).maybeSingle();
    if (!owner) return NextResponse.json({ error: "Owner đã bị khóa hoặc không còn tồn tại." }, { status: 403 });
    publicKey = owner.ssh_public_key;
    email = owner.username + "@accounts.mroc.internal";
    authUserId = owner.user_id;
  }

  const { data: consumed, error: consumeError } = await db.from("manager_ssh_challenges")
    .update({ used_at: new Date().toISOString() }).eq("id", challengeId).is("used_at", null)
    .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (consumeError || !consumed) return NextResponse.json({ error: "Challenge đã được sử dụng. Hãy thử lại." }, { status: 409 });

  if (!verifySshSignature(publicKey, row.challenge, signature)) {
    await db.from("security_events").insert({ event_type: "ssh_login_failed", severity: "warning", summary: "Xác thực SSH thất bại", actor_id: row.user_id || null, details: { role: row.role } });
    return NextResponse.json({ error: "Chữ ký SSH không hợp lệ." }, { status: 401 });
  }

  const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash || !authUserId) return NextResponse.json({ error: "Không tạo được phiên đăng nhập. Kiểm tra cấu hình Supabase Auth." }, { status: 500 });
  const grantToken = randomBytes(32).toString("base64url");
  const grantHash = createHash("sha256").update(grantToken).digest("hex");
  const { error: grantError } = await db.from("manager_ssh_login_grants").insert({
    token_hash: grantHash, user_id: authUserId, role: row.role,
    expires_at: new Date(Date.now() + 120_000).toISOString()
  });
  if (grantError) return NextResponse.json({ error: "Không tạo được mã hoàn tất đăng nhập SSH." }, { status: 500 });
  await db.from("security_events").insert({ event_type: "ssh_login_success", severity: "info", summary: row.role === "server" ? "Chủ server đăng nhập SSH" : "Owner đăng nhập SSH", actor_id: authUserId, details: { role: row.role } });
  return NextResponse.json({ token_hash: tokenHash, type: "magiclink", grant_token: grantToken });
}
