import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { parseEd25519PublicKey } from "@/lib/ssh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const role = body.role === "server" ? "server" : body.role === "owner" ? "owner" : "";
  if (!role) return NextResponse.json({ error: "Loại tài khoản không hợp lệ." }, { status: 400 });

  const db = createServiceClient();
  const ip = request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const ipHash = createHash("sha256").update((process.env.SUPABASE_SERVICE_ROLE_KEY || "mroc") + "|" + ip).digest("hex");
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await db.from("manager_ssh_challenges").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
  if ((count || 0) >= 10) return NextResponse.json({ error: "Quá nhiều lần yêu cầu SSH. Hãy thử lại sau 10 phút." }, { status: 429 });
  await db.from("manager_ssh_challenges").delete().lt("expires_at", new Date(Date.now() - 86_400_000).toISOString());
  let userId: string | null = null;
  if (role === "server") {
    if (!process.env.MR0C_ROOT_SSH_PUBLIC_KEY || !process.env.MR0C_ROOT_AUTH_EMAIL) {
      return NextResponse.json({ error: "Chủ server chưa cấu hình MR0C_ROOT_SSH_PUBLIC_KEY và MR0C_ROOT_AUTH_EMAIL trên Vercel." }, { status: 503 });
    }
    try { parseEd25519PublicKey(process.env.MR0C_ROOT_SSH_PUBLIC_KEY); }
    catch { return NextResponse.json({ error: "MR0C_ROOT_SSH_PUBLIC_KEY không phải SSH Ed25519 public key hợp lệ." }, { status: 503 }); }
  } else {
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return NextResponse.json({ error: "Nhập username Owner hợp lệ." }, { status: 400 });
    const { data: owner } = await db.from("manager_owner_accounts").select("user_id").eq("username", username).eq("active", true).maybeSingle();
    if (!owner) return NextResponse.json({ error: "Không tìm thấy Owner hoặc tài khoản đã bị khóa." }, { status: 404 });
    userId = owner.user_id;
  }

  const id = randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + 90_000).toISOString();
  const nonce = randomBytes(32).toString("base64url");
  const challenge = ["MR0C-SSH-AUTH-v1", role, id, nonce, request.nextUrl.origin, expiresAt].join("\n");
  const { error } = await db.from("manager_ssh_challenges").insert({ id, role, user_id: userId, challenge, expires_at: expiresAt, ip_hash: ipHash });
  if (error) return NextResponse.json({ error: "Không tạo được phiên xác thực SSH." }, { status: 500 });
  return NextResponse.json({ challenge_id: id, challenge, expires_at: expiresAt });
}
