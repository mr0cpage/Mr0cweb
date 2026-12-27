import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { findAuthUserByEmail } from "@/lib/resetKeyService";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`ssh-challenge:${getClientIp(request)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Quá nhiều yêu cầu SSH challenge. Thử lại sau." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  }
  const body = await request.json().catch(() => ({}));
  const role = body.role === "server" ? "server" : body.role === "owner" ? "owner" : "";
  const username = role === "server" ? "server" : clean(body.username, 32).toLowerCase();
  const fingerprint = clean(body.fingerprint, 100);
  if (!role || (role === "owner" && !/^[a-z0-9._-]{3,32}$/.test(username)) || !/^SHA256:[A-Za-z0-9+/]{20,50}$/.test(fingerprint)) {
    return NextResponse.json({ error: "Tài khoản hoặc fingerprint SSH không hợp lệ." }, { status: 400 });
  }

  const db = createServiceClient();
  let userId = "";
  if (role === "server") {
    const rootEmail = (process.env.MR0C_ROOT_AUTH_EMAIL || "").trim().toLowerCase();
    if (!rootEmail) return NextResponse.json({ error: "Chưa cấu hình Server Owner." }, { status: 503 });
    const { user: root, error } = await findAuthUserByEmail(db, rootEmail);
    if (error) return NextResponse.json({ error: "Không kiểm tra được Server Owner." }, { status: 500 });
    if (!root || root.app_metadata?.role !== "admin") return NextResponse.json({ error: "Tài khoản Server Owner không hợp lệ." }, { status: 403 });
    userId = root.id;
  } else {
    const { data: owner } = await db.from("manager_owner_accounts")
      .select("user_id,username,active").ilike("username", username).eq("active", true).maybeSingle();
    if (!owner) return NextResponse.json({ error: "Bạn đang log lậu. Owner không tồn tại hoặc đã bị khóa." }, { status: 403 });
    userId = owner.user_id;
  }

  const { data: key } = await db.from("manager_ssh_keys")
    .select("public_key,fingerprint").eq("user_id", userId).eq("role", role)
    .eq("username", username).eq("fingerprint", fingerprint).eq("active", true).is("revoked_at", null).maybeSingle();
  if (!key) return NextResponse.json({ error: "Bạn đang log lậu. SSH Key chưa được đăng ký hoặc đã bị thu hồi." }, { status: 403 });

  const nonce = randomBytes(32).toString("hex");
  const challenge = ["MR0C-SSH-AUTH-V1", nonce, fingerprint, userId].join("\n");
  const expiresAt = new Date(Date.now() + 90_000).toISOString();
  const { data: row, error } = await db.from("manager_ssh_auth_challenges").insert({
    user_id: userId, role, username, fingerprint, public_key: key.public_key,
    challenge, expires_at: expiresAt
  }).select("id").single();
  if (error || !row) return NextResponse.json({ error: "Không tạo được SSH challenge." }, { status: 500 });
  return NextResponse.json({ ok: true, challenge_id: row.id, challenge, expires_at: expiresAt });
}
