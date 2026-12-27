import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const BYPASS_MESSAGE = "Bạn đang bypass, hãy vượt link tử tế";

type Params = { params: Promise<{ publicId: string }> };

export async function POST(_request: NextRequest, { params }: Params) {
  const { publicId } = await params;
  if (!/^[a-f0-9]{16,64}$/i.test(publicId)) {
    return NextResponse.json({ ok: false, message: BYPASS_MESSAGE }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const db = createServiceClient();
  const { data, error } = await db.rpc("getkey_key_after_wait", { p_public_id: publicId });

  if (error) {
    console.error("GetKey unlock check failed:", error.message);
    return NextResponse.json({ ok: false, message: "Không thể xác minh lượt Get Key lúc này." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }

  if (!data?.ok) {
    return NextResponse.json({
      ok: false,
      code: data?.code ?? "invalid_attempt",
      message: BYPASS_MESSAGE,
      remaining_seconds: Number.isInteger(data?.remaining_seconds) ? data.remaining_seconds : undefined,
    }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({
    ok: true,
    key: data.key,
    revoked: data.revoked === true,
    expired: data.expired === true,
  }, { headers: { "Cache-Control": "no-store" } });
}
