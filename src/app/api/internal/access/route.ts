import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
export const dynamic="force-dynamic";
export async function GET(){
 let gate=await requireAdmin("chat.use");
 if(gate.response)gate=await requireAdmin("news.manage");
 if(gate.response)gate=await requireAdmin("modders.manage");
 if(gate.response)return gate.response;
 return NextResponse.json({
   isOwner:gate.admin!.role==="owner" || gate.admin!.role==="manager_owner",
   role:gate.admin!.role,
   permissions:gate.admin!.permissions,
   profile:gate.admin!.profile
 });
}
