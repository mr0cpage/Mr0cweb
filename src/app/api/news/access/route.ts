import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
export const dynamic="force-dynamic";
export async function GET(){
 const gate=await requireAdmin("news.manage");
 if(gate.response)return gate.response;
 return NextResponse.json({canPost:true,isOwner:gate.admin!.role==="owner",userId:gate.admin!.user.id});
}
