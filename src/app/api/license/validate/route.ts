
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const allowedOrigins = new Set([
  "https://rankedsurfers.com",
  "https://www.rankedsurfers.com",
]);

function corsHeaders(origin: string | null) {
  const headers = new Headers();
  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
  }
  return headers;
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(request.headers.get("origin")),
  });
}

export async function POST(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));

  try {
    const body = await request.json().catch(() => ({}));

    const key =
      typeof body.key === "string" ? body.key.trim().toUpperCase() : "";
    const deviceId =
      typeof body.device_id === "string" ? body.device_id.trim() : "";
    const deviceName =
      typeof body.device_name === "string"
        ? body.device_name.trim().slice(0, 80) || null
        : null;

    if (!key || key.length > 100 || !deviceId || deviceId.length > 128) {
      return NextResponse.json(
        { valid: false, reason: "missing_params" },
        { status: 400, headers }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceKey) {
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500, headers }
      );
    }

    const supabase = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await supabase.rpc(
      "validate_license_device",
      {
        p_key: key,
        p_device_id: deviceId,
        p_device_name: deviceName,
      }
    );

    if (error) {
      console.error("License RPC error:", error.message);
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500, headers }
      );
    }

    if (!data || typeof data.valid !== "boolean") {
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500, headers }
      );
    }

    return NextResponse.json(data, { headers });
  } catch (error) {
    console.error("License validation error:", error);
    return NextResponse.json(
      { valid: false, reason: "server_error" },
      { status: 500, headers }
    );
  }
}

