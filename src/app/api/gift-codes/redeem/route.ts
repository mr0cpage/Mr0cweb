import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {createServiceClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
 const body=await req.json().catch(()=>({}));
 const code=typeof body.code==="string"?body.code.trim().toUpperCase():"";
 if(!/^MR0C-GIFT-[A-Z0-9]{10}$/.test(code))return NextResponse.json({error:"Mã quà tặng không đúng định dạng."},{status:400});
 const ip=req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";
 const ua=req.headers.get("user-agent")||"";
 const requesterHash=createHash("sha256").update(ip+"|"+ua).digest("hex");
 const {data,error}=await createServiceClient().rpc("redeem_mroc_gift_code",{p_code:code,p_requester_hash:requesterHash});
 if(error)return NextResponse.json({error:"Không thể đổi mã lúc này."},{status:500});
 if(!data?.ok)return NextResponse.json({error:data?.error||"Không thể đổi mã."},{status:400});
 return NextResponse.json({key:data.key,product_ids:data.product_ids,expires_at:data.expires_at});
}
