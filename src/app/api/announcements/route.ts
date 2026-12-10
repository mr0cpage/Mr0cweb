import { NextRequest,NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const db=createServiceClient(),now=new Date().toISOString(),product=req.nextUrl.searchParams.get("product_id");
 let q=db.from("manager_announcements").select("id,title,content,image_url,product_ids,kind,starts_at,ends_at,created_at").eq("status","published").or("starts_at.is.null,starts_at.lte."+now).or("ends_at.is.null,ends_at.gt."+now).order("created_at",{ascending:false}).limit(100);
 const {data,error}=await q;if(error)return NextResponse.json({error:"Không tải được thông báo."},{status:500});
 const rows=(data||[]).filter(x=>!product||!x.product_ids?.length||x.product_ids.includes(product));
 return NextResponse.json({announcements:rows},{headers:{"Cache-Control":"public, s-maxage=60, stale-while-revalidate=120"}});
}