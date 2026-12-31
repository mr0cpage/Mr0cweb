import { NextRequest,NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const db=createServiceClient(),now=Date.now(),product=req.nextUrl.searchParams.get("product_id");
 const workspaceSlug=(req.nextUrl.searchParams.get("workspace")||"default").trim().slice(0,60);
 const workspace=await db.from("manager_workspaces").select("id").eq("slug",workspaceSlug).eq("is_archived",false).maybeSingle();
 if(workspace.error||!workspace.data)return NextResponse.json({error:"Workspace không tồn tại."},{status:404});
 const {data,error}=await db.from("manager_announcements").select("id,title,content,image_url,product_ids,kind,starts_at,ends_at,created_at").eq("workspace_id",workspace.data.id).eq("status","published").order("created_at",{ascending:false}).limit(100);
 if(error)return NextResponse.json({error:"Không tải được thông báo."},{status:500});
 const rows=(data||[]).filter(x=>(!x.starts_at||new Date(x.starts_at).getTime()<=now)&&(!x.ends_at||new Date(x.ends_at).getTime()>now)&&(!product||!x.product_ids?.length||x.product_ids.includes(product)));
 return NextResponse.json({announcements:rows},{headers:{"Cache-Control":"public, s-maxage=60, stale-while-revalidate=120"}});
}