import { NextResponse } from "next/server";
import { getAiActor } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  const { actor, response } = await getAiActor();
  if (response) return response;
  const { data, error } = await actor!.db.from("ai_agent_configs").select("id,agent_key,name,description,category,avatar,allowed_roles,enabled,is_public")
    .eq("enabled", true).order("category,name");
  if (error) return NextResponse.json({ error: "Không tải được danh sách AI Agent." }, { status: 500 });
  const agents = (data || []).filter((agent: any) => Array.isArray(agent.allowed_roles) && agent.allowed_roles.includes(actor!.role));
  return NextResponse.json({ agents });
}
