
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

type Body = {
  key?: unknown;
  device_id?: unknown;
  device_name?: unknown;
};

export async function POST(request: NextRequest) {
  try {
    const body: Body = await request.json().catch(() => ({}));

    const key =
      typeof body.key === "string"
        ? body.key.trim().toUpperCase()
        : "";

    const deviceId =
      typeof body.device_id === "string"
        ? body.device_id.trim()
        : "";

    const deviceName =
      typeof body.device_name === "string"
        ? body.device_name.trim().slice(0, 80) || null
        : null;

    if (
      !key ||
      key.length > 100 ||
      !deviceId ||
      deviceId.length > 128
    ) {
      return NextResponse.json(
        { valid: false, reason: "missing_params" },
        { status: 400 }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceKey) {
      console.error("Missing Supabase server environment.");
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500 }
      );
    }

    const supabase = createClient(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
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
      console.error("License validation RPC failed:", error.message);
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500 }
      );
    }

    if (
      !data ||
      typeof data !== "object" ||
      typeof data.valid !== "boolean"
    ) {
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("License validation failed:", error);
    return NextResponse.json(
      { valid: false, reason: "server_error" },
      { status: 500 }
    );
  }
}

