import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import {
  cleanString,
  deriveLicenseSessionKey,
  getLicenseServerSecret,
  hmacBase64Url,
  licenseCorsHeaders,
  safeEqualText,
  sha256Hex,
  LICENSE_HEARTBEAT_INTERVAL_SECONDS,
  LICENSE_SESSION_TTL_SECONDS,
} from "@/lib/licenseSecure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: licenseCorsHeaders(request.headers.get("origin")),
  });
}

export async function POST(request: NextRequest) {
  const headers = licenseCorsHeaders(request.headers.get("origin"));

  try {
    const limit = checkRateLimit(`license-v2-heartbeat:${getClientIp(request)}`, 120, 60_000);
    if (!limit.allowed) {
      headers.set("Retry-After", String(limit.retryAfterSeconds));
      return NextResponse.json(
        { valid: false, code: "rate_limited", message: "Quá nhiều heartbeat." },
        { status: 429, headers }
      );
    }

    const raw = await request.json().catch(() => ({}));
    const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const sessionToken = cleanString(body.session_token, 128);
    const nonce = cleanString(body.nonce, 128);
    const signature = cleanString(body.signature, 128);
    const timestampMs = typeof body.timestamp_ms === "number" ? body.timestamp_ms : NaN;

    if (!/^[A-Za-z0-9_-]{43}$/.test(sessionToken) ||
        !/^[A-Za-z0-9_-]{20,128}$/.test(nonce) ||
        !Number.isSafeInteger(timestampMs) ||
        !/^[A-Za-z0-9_-]{43}$/.test(signature)) {
      return NextResponse.json(
        { valid: false, code: "missing_params", message: "Heartbeat không hợp lệ." },
        { status: 400, headers }
      );
    }

    const serverSecret = getLicenseServerSecret();
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !serverSecret) {
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Server configuration error." },
        { status: 500, headers }
      );
    }

    const sessionKey = deriveLicenseSessionKey(sessionToken, serverSecret);
    const canonical = [
      "MR0C-LICENSE-HEARTBEAT-V1",
      "POST",
      "/api/license/v2/heartbeat",
      String(timestampMs),
      nonce,
    ].join("\n");
    if (!safeEqualText(signature, hmacBase64Url(sessionKey, canonical))) {
      return NextResponse.json(
        { valid: false, code: "invalid_signature", message: "Chữ ký heartbeat không hợp lệ." },
        { status: 403, headers }
      );
    }

    const db = createServiceClient();
    const { data, error } = await db.rpc("mroc_touch_license_session", {
      p_token_hash: sha256Hex(sessionToken),
      p_nonce_hash: sha256Hex(nonce),
      p_client_timestamp_ms: timestampMs,
      p_ttl_seconds: LICENSE_SESSION_TTL_SECONDS,
    });

    if (error) {
      console.error("License heartbeat RPC:", error.message);
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Không thể gia hạn phiên." },
        { status: 500, headers }
      );
    }
    if (!data || data.valid !== true || typeof data.session_expires_at !== "string") {
      return NextResponse.json(
        {
          valid: false,
          code: typeof data?.code === "string" ? data.code : "session_invalid",
          message: typeof data?.message === "string" ? data.message : "Phiên xác thực đã hết hạn hoặc bị thu hồi.",
        },
        { status: 403, headers }
      );
    }

    const serverTimeMs = Date.now();
    const responseCanonical = [
      "MR0C-LICENSE-HEARTBEAT-RESPONSE-V1",
      data.session_expires_at,
      String(serverTimeMs),
    ].join("\n");

    return NextResponse.json(
      {
        valid: true,
        session_expires_at: data.session_expires_at,
        heartbeat_interval_seconds: LICENSE_HEARTBEAT_INTERVAL_SECONDS,
        server_time_ms: serverTimeMs,
        signature: hmacBase64Url(sessionKey, responseCanonical),
      },
      { status: 200, headers }
    );
  } catch (error) {
    console.error("MR0C license heartbeat error:", error);
    return NextResponse.json(
      { valid: false, code: "server_error", message: "Server error." },
      { status: 500, headers }
    );
  }
}
