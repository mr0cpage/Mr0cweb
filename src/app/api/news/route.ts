import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
export const dynamic = "force-dynamic";
const allowedKinds = ["announcement","news","event"];
const safeName = (s:string) => s.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100);
export async function GET() {
 const { createServiceClient } = await import("@/lib/supabase/server");
 const db=createServiceClient();
 const {data,error}=await db.from("manager_posts").select("id,title,content,kind,attachments,is_pinned,author_id,author_name,created_at,updated_at").eq("status","published").order("is_pinned",{ascending:false}).order("created_at",{ascending:false}).limit(100);
 if(error)return NextResponse.json({error:"Không tải được bảng tin."},{status:500});
 return NextResponse.json({posts:data||[]});
}
export async function POST(req:NextRequest) {
 const gate=await requireAdmin("news.manage"); if(gate.response)return gate.response;
 const form=await req.formData();
 const title=String(form.get("title")||"").trim().slice(0,180);
 const content=String(form.get("content")||"").trim().slice(0,12000);
 const kind=String(form.get("kind")||"announcement");
 if(!title||!allowedKinds.includes(kind))return NextResponse.json({error:"Tiêu đề hoặc loại bài không hợp lệ."},{status:400});
 const db=gate.admin!.db, attachments:any[]=[];
 const files=form.getAll("files").filter((x):x is File=>x instanceof File && x.size>0);
 if(files.length>8)return NextResponse.json({error:"Mỗi bài tối đa 8 tệp."},{status:400});
 for(const file of files){
  if(file.size>15*1024*1024)return NextResponse.json({error:"Mỗi tệp tối đa 15 MB."},{status:400});
  const ext=(file.name.split(".").pop()||"").toLowerCase();
  const mimeOk=/^(image\/(jpeg|png|webp|gif)|application\/(pdf|zip|x-zip-compressed)|text\/plain)$/.test(file.type);
  if(!mimeOk)return NextResponse.json({error:"Định dạng chỉ hỗ trợ ảnh, PDF, TXT và ZIP."},{status:400});
  const path=gate.admin!.user.id+"/"+crypto.randomUUID()+"-"+safeName(file.name);
  const {error:uploadError}=await db.storage.from("manager-posts").upload(path,await file.arrayBuffer(),{contentType:file.type,upsert:false});
  if(uploadError)return NextResponse.json({error:"Tải tệp lên thất bại: "+uploadError.message},{status:500});
  const {data}=db.storage.from("manager-posts").getPublicUrl(path);
  attachments.push({name:file.name.slice(0,160),path,url:data.publicUrl,type:file.type,size:file.size});
 }
 const user=gate.admin!.user;
 const display=gate.admin!.profile?.display_name||user.user_metadata?.full_name||user.email||"MR0C Team";
 const {data,error}=await db.from("manager_posts").insert({title,content,kind,attachments,author_id:user.id,author_name:String(display).slice(0,100)}).select("*").single();
 if(error)return NextResponse.json({error:"Không lưu được bài viết: "+error.message},{status:500});
 return NextResponse.json({post:data});
}
export async function PATCH(req:NextRequest) {
 const gate=await requireAdmin("news.manage"); if(gate.response)return gate.response;
 const b=await req.json().catch(()=>({})), id=String(b.id||"");
 if(!id)return NextResponse.json({error:"Thiếu ID bài viết."},{status:400});
 const db=gate.admin!.db;
 const {data:post,error:readError}=await db.from("manager_posts").select("id,author_id").eq("id",id).maybeSingle();
 if(readError||!post)return NextResponse.json({error:"Không tìm thấy bài viết."},{status:404});
 if(gate.admin!.role!=="owner"&&post.author_id!==gate.admin!.user.id)return NextResponse.json({error:"Bạn chỉ có thể sửa bài do mình đăng."},{status:403});
 const patch:any={updated_at:new Date().toISOString()};
 if(typeof b.title==="string"&&b.title.trim())patch.title=b.title.trim().slice(0,180);
 if(typeof b.content==="string")patch.content=b.content.slice(0,12000);
 if(["announcement","news","event"].includes(b.kind))patch.kind=b.kind;
 if(gate.admin!.role==="owner"&&typeof b.is_pinned==="boolean")patch.is_pinned=b.is_pinned;
 if(gate.admin!.role==="owner"&&["published","draft","archived"].includes(b.status))patch.status=b.status;
 const {error}=await db.from("manager_posts").update(patch).eq("id",id);
 if(error)return NextResponse.json({error:error.message},{status:500});
 return NextResponse.json({ok:true});
}
export async function DELETE(req:NextRequest) {
 const gate=await requireAdmin("news.manage"); if(gate.response)return gate.response;
 const b=await req.json().catch(()=>({})), id=String(b.id||"");
 const db=gate.admin!.db;
 const {data:post}=await db.from("manager_posts").select("id,author_id,attachments").eq("id",id).maybeSingle();
 if(!post)return NextResponse.json({error:"Không tìm thấy bài viết."},{status:404});
 if(gate.admin!.role!=="owner"&&post.author_id!==gate.admin!.user.id)return NextResponse.json({error:"Bạn chỉ có thể xóa bài do mình đăng."},{status:403});
 const paths=Array.isArray(post.attachments)?post.attachments.map((x:any)=>x.path).filter((x:any)=>typeof x==="string"):[];
 if(paths.length)await db.storage.from("manager-posts").remove(paths);
 const {error}=await db.from("manager_posts").delete().eq("id",id);
 if(error)return NextResponse.json({error:error.message},{status:500});
 return NextResponse.json({ok:true});
}
