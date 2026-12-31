import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {createServiceClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
 const body=await req.json().catch(()=>({})),code=typeof body.code==="string"?body.code.trim().toUpperCase():"";
 if(!/^MR0C-REF-[A-Z0-9]{10}$/.test(code))return NextResponse.json({error:"Mã giới thiệu không đúng định dạng."},{status:400});
 const ip=req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";
 const hash=createHash("sha256").update(ip+"|"+(req.headers.get("user-agent")||"")).digest("hex");
 const {data,error}=await createServiceClient().rpc("track_mroc_referral",{p_code:code,p_referred_hash:hash});
 if(error)return NextResponse.json({error:"Không thể ghi nhận lượt giới thiệu."},{status:500});
 if(!data?.ok)return NextResponse.json({error:data?.error||"Không thể ghi nhận."},{status:400});
 return NextResponse.json({ok:true});
}
