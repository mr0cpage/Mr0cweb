import { createHash, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { accountStatus } from "@/lib/resetKeyService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");

export async function POST(request: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Server chưa cấu hình dịch vụ xác thực." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({}));
  const requestId = typeof body.request_id === "string" ? body.request_id : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || Array.from(code).length !== 12 || !/^[a-zA-Z0-9@!#₫%^&*+\-= ?]+$/.test(code.replace(/ /g, ""))) {
    return NextResponse.json({ error: "Mã đăng nhập 12 ký tự không hợp lệ." }, { status: 400 });
  }
  const db = createServiceClient();
  const { data: row, error } = await db.from("manager_email_login_otps")
    .select("id,user_id,account_email,code_hash,attempts,expires_at,used_at")
    .eq("id", requestId).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error || !row) return NextResponse.json({ error: "Mã đã hết hạn, đã dùng hoặc không tồn tại." }, { status: 410 });
  if (row.attempts >= 5) return NextResponse.json({ error: "Đã nhập sai quá số lần. Hãy yêu cầu mã mới." }, { status: 429 });
  const expected = Buffer.from(row.code_hash, "hex");
  const actual = Buffer.from(hash(code), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await db.from("manager_email_login_otps").update({ attempts: row.attempts + 1 }).eq("id", row.id).eq("attempts", row.attempts);
    return NextResponse.json({ error: "Mã xác minh không chính xác." }, { status: 401 });
  }

  const { data: userData, error: userError } = await db.auth.admin.getUserById(row.user_id);
  const user = userData?.user;
  if (userError || !user?.email || user.email.toLowerCase() !== row.account_email.toLowerCase()) {
    return NextResponse.json({ error: "Tài khoản đã thay đổi hoặc không còn tồn tại." }, { status: 403 });
  }
  const status = await accountStatus(db, user.id);
  if (!status?.active) return NextResponse.json({ error: "Tài khoản đã bị khóa hoặc không còn quyền đăng nhập." }, { status: 403 });

  const { data: consumed } = await db.from("manager_email_login_otps")
    .update({ used_at: new Date().toISOString() }).eq("id", row.id).is("used_at", null)
    .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (!consumed) return NextResponse.json({ error: "Mã vừa được sử dụng ở nơi khác." }, { status: 409 });

  const { data: link, error: linkError } = await db.auth.admin.generateLink({
    type: "magiclink", email: user.email,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) return NextResponse.json({ error: "Không tạo được phiên đăng nhập." }, { status: 500 });
  return NextResponse.json({ ok: true, token_hash: tokenHash, type: "magiclink" });
}
