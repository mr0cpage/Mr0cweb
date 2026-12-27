import { NextRequest, NextResponse } from "next/server";
import { getAiActor } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { actor, response } = await getAiActor();
  if (response) return response;
  const id = new URL(request.url).searchParams.get("conversation_id") || "";
  if (!id) return NextResponse.json({ error: "Thiếu conversation_id." }, { status: 400 });
  const { data: conversation } = await actor!.db.from("ai_conversations").select("id").eq("id", id).eq("user_id", actor!.userId).maybeSingle();
  if (!conversation) return NextResponse.json({ error: "Không tìm thấy hội thoại." }, { status: 404 });
  const { data, error } = await actor!.db.from("ai_messages").select("id,role,content,created_at").eq("conversation_id", id).eq("user_id", actor!.userId).order("created_at").limit(200);
  if (error) return NextResponse.json({ error: "Không tải được tin nhắn." }, { status: 500 });
  return NextResponse.json({ messages: data || [] });
}
