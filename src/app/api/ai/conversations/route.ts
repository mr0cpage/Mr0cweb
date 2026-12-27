import { NextRequest, NextResponse } from "next/server";
import { getAiActor } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  const { actor, response } = await getAiActor();
  if (response) return response;
  const { data, error } = await actor!.db.from("ai_conversations").select("id,title,agent_id,created_at,updated_at")
    .eq("user_id", actor!.userId).order("updated_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ error: "Không tải được lịch sử hội thoại." }, { status: 500 });
  return NextResponse.json({ conversations: data || [] });
}

export async function PATCH(request: NextRequest) {
  const { actor, response } = await getAiActor();
  if (response) return response;
  const body = await request.json().catch(() => ({}));
  const id = String(body.id || "");
  const title = String(body.title || "").trim().slice(0, 120);
  if (!id || !title) return NextResponse.json({ error: "Thiếu ID hoặc tiêu đề." }, { status: 400 });
  const { data, error } = await actor!.db.from("ai_conversations").update({ title, updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", actor!.userId).select("id").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Không tìm thấy hội thoại." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const { actor, response } = await getAiActor();
  if (response) return response;
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Thiếu ID hội thoại." }, { status: 400 });
  const { data, error } = await actor!.db.from("ai_conversations").delete().eq("id", id).eq("user_id", actor!.userId).select("id").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Không tìm thấy hội thoại." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
