import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");

export async function POST(request: NextRequest){
 const rl = checkRateLimit(`enroll:${getClientIp(request)}`, 10, 3600_000);
 if (!rl.allowed) {
  return NextResponse.json({ error: "Bạn đã tạo quá nhiều mã thiết bị. Thử lại sau." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
 }
 const db=createServiceClient();
 const code="MR0C-"+randomBytes(18).toString("hex").toUpperCase();
 const {error}=await db.from("manager_device_enrollment_codes").insert({
  code_hash:hash(code),code_hint:code.slice(-8),status:"pending",
  expires_at:new Date(Date.now()+30*24*60*60_000).toISOString()
 });
 if(error)return NextResponse.json({error:"Không tạo được mã thiết bị. Thử lại."},{status:500});
 return NextResponse.json({ok:true,device_code:code,status:"pending",message:"Gửi mã này cho Server Owner để được duyệt."});
}
