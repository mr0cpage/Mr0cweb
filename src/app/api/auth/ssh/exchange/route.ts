import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const code = typeof body.login_code === "string" ? body.login_code.trim() : "";
  const role = body.role === "server" ? "server" : body.role === "owner" ? "owner" : "";
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "server";
  if (!/^\d{8}$/.test(code) || !role || (role === "owner" && !/^[a-z0-9._-]{3,32}$/.test(username))) {
    return NextResponse.json({ error: "Tên tài khoản hoặc mã đăng nhập SSH không hợp lệ." }, { status: 400 });
  }

  const db = createServiceClient();
  const { data: grant } = await db.from("manager_ssh_login_grants")
    .select("id,user_id,role,key_fingerprint,expires_at,used_at")
    .eq("token_hash", hash(code)).eq("role", role).is("used_at", null)
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!grant) return NextResponse.json({ error: "Bạn đang log lậu. Mã SSH đã hết hạn hoặc đã được sử dụng." }, { status: 403 });
  const { data: activeKey } = await db.from("manager_ssh_keys").select("id")
    .eq("user_id", grant.user_id).eq("role", grant.role).eq("fingerprint", grant.key_fingerprint)
    .eq("active", true).is("revoked_at", null).maybeSingle();
  if (!activeKey) return NextResponse.json({ error: "Bạn đang log lậu. SSH Key đã bị thu hồi." }, { status: 403 });

  const { data: userData, error: userError } = await db.auth.admin.getUserById(grant.user_id);
  if (userError || !userData.user) return NextResponse.json({ error: "Tài khoản không còn tồn tại." }, { status: 404 });

  let authEmail = userData.user.email || "";
  if (role === "server") {
    const rootEmail = (process.env.MR0C_ROOT_AUTH_EMAIL || "").trim().toLowerCase();
    if (userData.user.app_metadata?.role !== "admin" || authEmail.toLowerCase() !== rootEmail) {
      return NextResponse.json({ error: "Tài khoản Server Owner không hợp lệ." }, { status: 403 });
    }
  } else {
    const { data: owner } = await db.from("manager_owner_accounts")
      .select("user_id,username,active,auth_email").eq("user_id", grant.user_id)
      .ilike("username", username).eq("active", true).maybeSingle();
    if (!owner || userData.user.app_metadata?.role !== "admin_owner") {
      return NextResponse.json({ error: "Bạn đang log lậu. Owner không khớp với SSH Key." }, { status: 403 });
    }
    authEmail = (owner.auth_email || authEmail).toLowerCase();
    if (!authEmail || authEmail !== userData.user.email?.toLowerCase()) {
      return NextResponse.json({ error: "Gmail Owner không còn hợp lệ." }, { status: 403 });
    }
  }

  const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: "magiclink", email: authEmail });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return NextResponse.json({ error: "Không tạo được phiên đăng nhập Supabase." }, { status: 500 });
  return NextResponse.json({ ok: true, token_hash: tokenHash, type: "magiclink", grant_token: code });
}
