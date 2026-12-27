import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ publicId: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { publicId } = await params;
  if (!/^[a-f0-9]{16,64}$/i.test(publicId)) {
    return NextResponse.json({ ok: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const db = createServiceClient();
  const { data, error } = await db.rpc("start_getkey_link4m", { p_public_id: publicId });
  if (error || !data?.ok || typeof data.url !== "string") {
    console.error("GetKey Link4m start failed:", error?.message ?? data?.code);
    return NextResponse.json({ ok: false, message: "Không thể mở link Get Key." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  let target: URL;
  try {
    target = new URL(data.url);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const host = target.hostname.toLowerCase();
  if (target.protocol !== "https:" || !(host === "link4m.com" || host.endsWith(".link4m.com") || host === "link4m.co" || host.endsWith(".link4m.co") || host === "link4m.org" || host.endsWith(".link4m.org") || host === "link4m.net" || host.endsWith(".link4m.net"))) {
    return NextResponse.json({ ok: false, message: "Link Link4m không hợp lệ." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.redirect(target, { status: 302, headers: { "Cache-Control": "no-store" } });
}
