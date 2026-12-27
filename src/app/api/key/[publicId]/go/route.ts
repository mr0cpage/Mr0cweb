import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { isAllowedLink4mUrl } from "@/lib/link4m";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ publicId: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { publicId: rawPublicId } = await params;
  const publicId = rawPublicId.toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(publicId)) {
    return NextResponse.json({ ok: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const db = createServiceClient();
  const { data, error } = await db.rpc("start_getkey_link4m", { p_public_id: publicId });
  if (error || !data?.ok || typeof data.url !== "string") {
    const code = data?.code;
    if (code === "revoked") {
      return NextResponse.json({ ok: false, code: "revoked", message: "Key này đã bị khóa." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    if (code === "expired") {
      return NextResponse.json({ ok: false, code: "expired", message: "Key này đã hết hạn." }, { status: 410, headers: { "Cache-Control": "no-store" } });
    }
    console.error("GetKey Link4m start failed:", error?.message ?? code);
    return NextResponse.json({ ok: false, message: "Không thể mở link Get Key." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  if (!isAllowedLink4mUrl(data.url, true)) {
    return NextResponse.json({ ok: false, message: "Link Link4m không hợp lệ." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const target = new URL(data.url);
  return NextResponse.redirect(target, { status: 302, headers: { "Cache-Control": "no-store" } });
}
