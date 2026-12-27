import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const BYPASS_MESSAGE = "Bạn đang bypass, hãy vượt link tử tế";

type Params = { params: Promise<{ publicId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const { publicId: rawPublicId } = await params;
  const publicId = rawPublicId.toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(publicId)) {
    return NextResponse.json({ ok: false, code: "invalid_attempt", message: BYPASS_MESSAGE }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const rl = checkRateLimit(`unlock:${getClientIp(request)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, code: "rate_limited", message: "Kiểm tra quá nhanh. Vui lòng chờ giây lát." },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const db = createServiceClient();
  const { data, error } = await db.rpc("getkey_key_after_wait", { p_public_id: publicId });

  if (error) {
    console.error("GetKey unlock check failed:", error.message);
    return NextResponse.json({ ok: false, code: "server_error", message: "Không thể xác minh lượt Get Key lúc này." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }

  if (!data?.ok) {
    const code = typeof data?.code === "string" ? data.code : "invalid_attempt";
    const message = code === "revoked"
      ? "Key đã bị khóa."
      : code === "expired"
        ? "Key đã hết hạn."
        : code === "missing_key" || code === "missing_link"
          ? "Không tìm thấy Key hợp lệ cho liên kết này."
          : BYPASS_MESSAGE;
    const status = code === "expired" ? 410 : code === "missing_key" || code === "missing_link" ? 404 : 403;
    return NextResponse.json({
      ok: false,
      code,
      revoked: code === "revoked",
      expired: code === "expired",
      message,
    }, { status, headers: { "Cache-Control": "no-store" } });
  }

  // Defense in depth: never expose the key string if an older RPC version flags it revoked/expired.
  if (data.revoked === true) {
    return NextResponse.json({ ok: false, code: "revoked", revoked: true, expired: false, message: "Key đã bị khóa." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  if (data.expired === true) {
    return NextResponse.json({ ok: false, code: "expired", revoked: false, expired: true, message: "Key đã hết hạn." }, { status: 410, headers: { "Cache-Control": "no-store" } });
  }
  if (typeof data.key !== "string" || !data.key) {
    return NextResponse.json({ ok: false, code: "missing_key", message: "Không tìm thấy Key hợp lệ." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({
    ok: true,
    key: data.key,
    revoked: false,
    expired: false,
  }, { headers: { "Cache-Control": "no-store" } });
}
