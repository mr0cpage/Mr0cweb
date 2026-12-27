import { createHash, randomBytes, randomInt } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { verifyOpenSshSignature } from "@/lib/ssh";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`ssh-verify:${getClientIp(request)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Quá nhiều lần xác minh SSH. Thử lại sau." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  }
  const body = await request.json().catch(() => ({}));
  const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
  const signature = typeof body.signature_base64 === "string" ? body.signature_base64 : "";
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || signature.length < 100 || signature.length > 16_000) {
    return NextResponse.json({ error: "SSH challenge hoặc chữ ký không hợp lệ." }, { status: 400 });
  }

  const db = createServiceClient();
  const { data: challenge } = await db.from("manager_ssh_auth_challenges")
    .select("id,user_id,role,username,fingerprint,public_key,challenge,expires_at,used_at")
    .eq("id", challengeId).maybeSingle();
  if (!challenge || challenge.used_at || new Date(challenge.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Bạn đang log lậu. SSH challenge đã hết hạn hoặc được sử dụng." }, { status: 403 });
  }
  const { data: activeKey } = await db.from("manager_ssh_keys").select("id")
    .eq("user_id", challenge.user_id).eq("role", challenge.role)
    .eq("fingerprint", challenge.fingerprint).eq("active", true).is("revoked_at", null).maybeSingle();
  if (!activeKey) return NextResponse.json({ error: "Bạn đang log lậu. SSH Key đã bị thu hồi." }, { status: 403 });
  if (!verifyOpenSshSignature(signature, challenge.challenge, challenge.public_key)) {
    return NextResponse.json({ error: "Bạn đang log lậu. Chữ ký không khớp SSH Key đã đăng ký." }, { status: 403 });
  }

  const { data: consumed } = await db.from("manager_ssh_auth_challenges")
    .update({ used_at: new Date().toISOString() }).eq("id", challenge.id).is("used_at", null)
    .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (!consumed) return NextResponse.json({ error: "SSH challenge đã được sử dụng." }, { status: 409 });

  const loginCode = String(randomInt(10_000_000, 100_000_000));
  const monitorToken = randomBytes(32).toString("base64url");
  const { error } = await db.from("manager_ssh_login_grants").insert({
    token_hash: hash(loginCode), monitor_token_hash: hash(monitorToken),
    user_id: challenge.user_id, role: challenge.role, key_fingerprint: challenge.fingerprint,
    expires_at: new Date(Date.now() + 120_000).toISOString()
  });
  if (error) return NextResponse.json({ error: "Không tạo được mã đăng nhập SSH." }, { status: 500 });

  return NextResponse.json({
    ok: true, login_code: loginCode, monitor_token: monitorToken,
    role: challenge.role, username: challenge.username, expires_in: 120
  });
}
