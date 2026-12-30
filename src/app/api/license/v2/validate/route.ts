import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import {
  cleanString,
  deriveLicenseSessionKey,
  getLicenseServerSecret,
  hmacBase64Url,
  isValidProductId,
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
    const limit = checkRateLimit(`license-v2-validate:${getClientIp(request)}`, 30, 60_000);
    if (!limit.allowed) {
      headers.set("Retry-After", String(limit.retryAfterSeconds));
      return NextResponse.json(
        { valid: false, code: "rate_limited", message: "Quá nhiều yêu cầu xác thực." },
        { status: 429, headers }
      );
    }

    const raw = await request.json().catch(() => ({}));
    const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const key = cleanString(body.key).toUpperCase();
    const productId = cleanString(body.product_id).toLowerCase();
    const deviceId = cleanString(body.device_id);
    const deviceName = cleanString(body.device_name).slice(0, 80) || null;
    const challengeId = cleanString(body.challenge_id);
    const challenge = cleanString(body.challenge);
    const proof = cleanString(body.proof);

    if (!key || key.length > 100 || !deviceId || deviceId.length > 128 ||
        !isValidProductId(productId) || !challengeId ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(challengeId) ||
        !/^[A-Za-z0-9_-]{43}$/.test(challenge) || !/^[A-Za-z0-9_-]{43}$/.test(proof)) {
      return NextResponse.json(
        { valid: false, code: "missing_params", message: "Thông tin xác thực không hợp lệ." },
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

    const db = createServiceClient();
    const { data: challengeRow, error: challengeError } = await db
      .from("license_auth_challenges")
      .select("id,key_hash,product_id,device_id,challenge_hash,expires_at,consumed_at")
      .eq("id", challengeId)
      .maybeSingle();

    if (challengeError) {
      console.error("License challenge lookup:", challengeError.message);
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Không kiểm tra được challenge." },
        { status: 500, headers }
      );
    }

    if (!challengeRow || challengeRow.consumed_at ||
        new Date(challengeRow.expires_at).getTime() <= Date.now() ||
        challengeRow.product_id !== productId ||
        challengeRow.device_id !== deviceId ||
        !safeEqualText(challengeRow.key_hash, sha256Hex(key)) ||
        !safeEqualText(challengeRow.challenge_hash, sha256Hex(challenge))) {
      return NextResponse.json(
        { valid: false, code: "challenge_invalid", message: "Challenge không hợp lệ, đã hết hạn hoặc đã được sử dụng." },
        { status: 403, headers }
      );
    }

    const challengeMessage = [
      "MR0C-LICENSE-CHALLENGE-V1",
      challenge,
      productId,
      deviceId,
    ].join("\n");
    const expectedProof = hmacBase64Url(key, challengeMessage);
    if (!safeEqualText(proof, expectedProof)) {
      return NextResponse.json(
        { valid: false, code: "challenge_proof_invalid", message: "Xác minh challenge thất bại." },
        { status: 403, headers }
      );
    }

    const consumedAt = new Date().toISOString();
    const { data: consumed, error: consumeError } = await db
      .from("license_auth_challenges")
      .update({ consumed_at: consumedAt })
      .eq("id", challengeId)
      .is("consumed_at", null)
      .gt("expires_at", consumedAt)
      .select("id")
      .maybeSingle();

    if (consumeError || !consumed) {
      return NextResponse.json(
        { valid: false, code: "challenge_replayed", message: "Challenge đã được sử dụng hoặc hết hạn." },
        { status: 403, headers }
      );
    }

    const { data: banned, error: banError } = await db
      .from("global_device_bans")
      .select("device_id")
      .eq("device_id", deviceId)
      .maybeSingle();

    if (banError) {
      console.error("License validation device-ban lookup:", banError.message);
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Không thể kiểm tra thiết bị." },
        { status: 500, headers }
      );
    }
    if (banned) {
      return NextResponse.json(
        { valid: false, code: "device_banned", message: "Thiết bị của bạn đã bị cấm do vi phạm" },
        { status: 403, headers }
      );
    }

    const { getMaintenanceStatus } = await import("@/lib/maintenance");
    const maintenance = await getMaintenanceStatus(productId);
    if (maintenance.active) {
      return NextResponse.json(
        { valid: false, code: "maintenance", message: maintenance.message },
        { status: 503, headers }
      );
    }

    const { data: licenseData, error: licenseError } = await db.rpc("validate_license_device", {
      p_key: key,
      p_product_id: productId,
      p_device_id: deviceId,
      p_device_name: deviceName,
    });

    if (licenseError) {
      console.error("License validation RPC:", licenseError.message);
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Lỗi máy chủ khi xác thực license." },
        { status: 500, headers }
      );
    }
    if (!licenseData || typeof licenseData.valid !== "boolean") {
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Phản hồi license không hợp lệ." },
        { status: 500, headers }
      );
    }
    if (!licenseData.valid) {
      return NextResponse.json(licenseData, { status: 403, headers });
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const tokenHash = sha256Hex(sessionToken);
    const { data: sessionData, error: sessionError } = await db.rpc("mroc_issue_license_session", {
      p_key: key,
      p_product_id: productId,
      p_device_id: deviceId,
      p_token_hash: tokenHash,
      p_ttl_seconds: LICENSE_SESSION_TTL_SECONDS,
    });

    if (sessionError) {
      console.error("License session issue RPC:", sessionError.message);
      return NextResponse.json(
        { valid: false, code: "session_issue_failed", message: "Không tạo được phiên xác thực." },
        { status: 500, headers }
      );
    }
    if (!sessionData || sessionData.valid !== true || typeof sessionData.session_expires_at !== "string") {
      return NextResponse.json(
        {
          valid: false,
          code: typeof sessionData?.code === "string" ? sessionData.code : "session_issue_failed",
          message: typeof sessionData?.message === "string" ? sessionData.message : "Phiên xác thực không hợp lệ.",
        },
        { status: 403, headers }
      );
    }

    const sessionKey = deriveLicenseSessionKey(sessionToken, serverSecret);
    const licenseExpiresAt = typeof licenseData.expires_at === "string" ? licenseData.expires_at : null;
    const responsePayload = {
      valid: true,
      message: licenseData.message || "License valid",
      product_id: productId,
      expires_at: licenseExpiresAt,
      activated_at: licenseData.activated_at ?? null,
      is_permanent: licenseData.is_permanent === true,
      device_limit: licenseData.device_limit ?? null,
      session_token: sessionToken,
      session_key: sessionKey,
      session_expires_at: sessionData.session_expires_at,
      heartbeat_interval_seconds: LICENSE_HEARTBEAT_INTERVAL_SECONDS,
      server_time_ms: Date.now(),
    };
    const responseCanonical = [
      "MR0C-LICENSE-VALIDATE-RESPONSE-V1",
      sessionToken,
      responsePayload.session_expires_at,
      licenseExpiresAt || "",
      productId,
      deviceId,
    ].join("\n");

    return NextResponse.json(
      { ...responsePayload, signature: hmacBase64Url(sessionKey, responseCanonical) },
      { status: 200, headers }
    );
  } catch (error) {
    console.error("MR0C v2 license validation error:", error);
    return NextResponse.json(
      { valid: false, code: "server_error", message: "Server error." },
      { status: 500, headers }
    );
  }
}
