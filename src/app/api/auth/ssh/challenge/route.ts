import { NextResponse } from "next/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(){
 return NextResponse.json({error:"SSH key login đã được thay bằng Device ID và Gmail OTP."},{status:410});
}
