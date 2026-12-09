import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

type Body = {
  key?: string;
  device_id?: string;
  device_name?: string;
};

export async function POST(request: NextRequest) {
  try {
    const body: Body = await request.json().catch(() => ({}));
    const key = (body.key || "").trim().toUpperCase();
    const deviceId = (body.device_id || "").trim();
    const deviceName = (body.device_name || "").trim().slice(0, 80) || null;

    if (!key || !deviceId) {
      return NextResponse.json(
        { valid: false, reason: "missing_params" },
        { status: 400 }
      );
    }

    // 1. Tìm key
    const { data: license, error: findError } = await supabase
      .from("license_keys")
      .select("id, key, product, status, device_limit, expires_at")
      .eq("key", key)
      .maybeSingle();

    if (findError) {
      console.error("find license error:", findError);
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500 }
      );
    }

    if (!license) {
      return NextResponse.json({ valid: false, reason: "invalid" });
    }

    // 2. Kiểm tra status
    if (license.status !== "active") {
      return NextResponse.json({ valid: false, reason: "revoked" });
    }

    // 3. Kiểm tra hết hạn
    if (license.expires_at && new Date(license.expires_at) < new Date()) {
      return NextResponse.json({ valid: false, reason: "expired" });
    }

    // 4. Kiểm tra product (extension hoặc both)
    if (license.product === "website") {
      return NextResponse.json({ valid: false, reason: "product_mismatch" });
    }

    // 5. Kiểm tra thiết bị đã đăng ký chưa
    const { data: existingDevice } = await supabase
      .from("license_devices")
      .select("id")
      .eq("license_id", license.id)
      .eq("device_id", deviceId)
      .maybeSingle();

    if (existingDevice) {
      // Cập nhật last_seen
      await supabase
        .from("license_devices")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("id", existingDevice.id);

      return NextResponse.json({
        valid: true,
        status: "active",
        expires_at: license.expires_at,
        product: license.product,
      });
    }

    // 6. Đếm số thiết bị hiện tại
    const { count, error: countError } = await supabase
      .from("license_devices")
      .select("*", { count: "exact", head: true })
      .eq("license_id", license.id);

    if (countError) {
      console.error("count devices error:", countError);
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500 }
      );
    }

    if ((count ?? 0) >= license.device_limit) {
      return NextResponse.json({ valid: false, reason: "device_limit" });
    }

    // 7. Đăng ký thiết bị mới
    const { error: insertError } = await supabase.from("license_devices").insert({
      license_id: license.id,
      device_id: deviceId,
      device_name: deviceName,
    });

    if (insertError) {
      console.error("insert device error:", insertError);
      // Có thể bị race condition unique → coi như đã đăng ký
      if (insertError.code === "23505") {
        return NextResponse.json({
          valid: true,
          status: "active",
          expires_at: license.expires_at,
          product: license.product,
        });
      }
      return NextResponse.json(
        { valid: false, reason: "server_error" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      valid: true,
      status: "active",
      expires_at: license.expires_at,
      product: license.product,
    });
  } catch (err) {
    console.error("validate error:", err);
    return NextResponse.json(
      { valid: false, reason: "server_error" },
      { status: 500 }
    );
  }
}
