import { NextRequest,NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/admin";
export const runtime="nodejs";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
export async function POST(req:NextRequest){
 const g=await requireAdmin();if(g.response)return g.response;
 const form=await req.formData(),file=form.get("file");
 if(!(file instanceof File))return fail("Chọn một ảnh.");
 if(file.size<1||file.size>5*1024*1024)return fail("Ảnh phải nhỏ hơn 5 MB.");
 const allowed=["image/png","image/jpeg","image/webp","image/gif","image/svg+xml"];
 if(!allowed.includes(file.type))return fail("Định dạng ảnh không được hỗ trợ.");
 const ext=({ "image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif","image/svg+xml":"svg"} as Record<string,string>)[file.type];
 const path=g.admin!.user.id+"/"+randomUUID()+"."+ext,db=g.admin!.db,storage=db.storage.from("manager-assets");
 const bytes=Buffer.from(await file.arrayBuffer());
 const up=await storage.upload(path,bytes,{contentType:file.type,upsert:false,cacheControl:"31536000"});
 if(up.error)return fail(up.error.message,500);
 const url=storage.getPublicUrl(path).data.publicUrl;
 const row=await db.from("manager_assets").insert({name:file.name.slice(0,180),category:String(form.get("category")||"other"),storage_path:path,public_url:url,mime_type:file.type,size_bytes:file.size,created_by:g.admin!.user.id}).select("*").single();
 if(row.error){await storage.remove([path]);return fail(row.error.message,500);}
 return NextResponse.json({asset:row.data},{status:201});
}
export async function DELETE(req:NextRequest){
 const g=await requireAdmin();if(g.response)return g.response;const id=req.nextUrl.searchParams.get("id");
 if(!id)return fail("Thiếu ID.");const db=g.admin!.db;
 const row=await db.from("manager_assets").select("storage_path").eq("id",id).maybeSingle();
 if(row.error||!row.data)return fail("Không tìm thấy ảnh.",404);
 const rm=await db.storage.from("manager-assets").remove([row.data.storage_path]);if(rm.error)return fail(rm.error.message,500);
 const del=await db.from("manager_assets").delete().eq("id",id);if(del.error)return fail(del.error.message,500);
 return NextResponse.json({ok:true});
}