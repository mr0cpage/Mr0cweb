import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import {
  cleanString,
  isValidProductId,
  licenseCorsHeaders,
  sha256Hex,
  LICENSE_CHALLENGE_TTL_SECONDS,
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
    const limit = checkRateLimit(`license-v2-challenge:${getClientIp(request)}`, 30, 60_000);
    if (!limit.allowed) {
      headers.set("Retry-After", String(limit.retryAfterSeconds));
      return NextResponse.json(
        { valid: false, code: "rate_limited", message: "Quá nhiều yêu cầu. Vui lòng thử lại." },
        { status: 429, headers }
      );
    }

    const raw = await request.json().catch(() => ({}));
    const body = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const key = cleanString(body.key).toUpperCase();
    const productId = cleanString(body.product_id).toLowerCase();
    const deviceId = cleanString(body.device_id);

    if (!key || key.length > 100 || !deviceId || deviceId.length > 128 ||
        !productId || productId.length > 64 || !isValidProductId(productId)) {
      return NextResponse.json(
        { valid: false, code: "missing_params", message: "Thiếu hoặc sai key, product_id hoặc device_id." },
        { status: 400, headers }
      );
    }

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Server configuration error." },
        { status: 500, headers }
      );
    }

    const db = createServiceClient();
    const { data: banned, error: banError } = await db
      .from("global_device_bans")
      .select("device_id")
      .eq("device_id", deviceId)
      .maybeSingle();

    if (banError) {
      console.error("License challenge device-ban lookup:", banError.message);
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

    const staleCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { error: cleanupError } = await db
      .from("license_auth_challenges")
      .delete()
      .lt("expires_at", staleCutoff);
    if (cleanupError) {
      console.warn("License challenge cleanup:", cleanupError.message);
    }

    const challenge = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + LICENSE_CHALLENGE_TTL_SECONDS * 1000).toISOString();

    const { data: row, error } = await db
      .from("license_auth_challenges")
      .insert({
        key_hash: sha256Hex(key),
        product_id: productId,
        device_id: deviceId,
        challenge_hash: sha256Hex(challenge),
        expires_at: expiresAt,
      })
      .select("id")
      .single();

    if (error || !row) {
      console.error("License challenge insert:", error?.message);
      return NextResponse.json(
        { valid: false, code: "server_error", message: "Không tạo được challenge." },
        { status: 500, headers }
      );
    }

    return NextResponse.json(
      {
        valid: true,
        challenge_id: row.id,
        challenge,
        expires_at: expiresAt,
        server_time_ms: Date.now(),
      },
      { status: 200, headers }
    );
  } catch (error) {
    console.error("License challenge error:", error);
    return NextResponse.json(
      { valid: false, code: "server_error", message: "Server error." },
      { status: 500, headers }
    );
  }
}
