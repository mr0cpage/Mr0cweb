import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { createServiceClient } from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
const str=(v:unknown,n=500)=>typeof v==="string"?v.trim().slice(0,n):"";
function ipHash(req:NextRequest){const raw=req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||req.headers.get("x-real-ip")||"";if(!raw)return null;return createHash("sha256").update(process.env.SUPABASE_SERVICE_ROLE_KEY+"|"+raw).digest("hex");}
function hashToken(token:string){return createHash("sha256").update(token).digest("hex");}
export async function POST(req:NextRequest){
 const ip=ipHash(req);if(!ip)return fail("Không xác định được kết nối. Hãy thử tải lại trang.",400);
 const b=await req.json().catch(()=>({}));
 if(str(b.website,200))return NextResponse.json({ok:true});
 const name=str(b.name,80),email=str(b.email,180).toLowerCase(),product=str(b.product,120),subject=str(b.subject,160),body=str(b.message,6000);
 if(!name||!email||!product||!subject||!body)return fail("Vui lòng điền đầy đủ thông tin.");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail("Email không hợp lệ.");
 if(body.length<10)return fail("Nội dung cần ít nhất 10 ký tự.");
 const db=createServiceClient();
 const {data:existing,error:lookupError}=await db.from("support_tickets").select("id,status").eq("ip_hash",ip).neq("status","closed").maybeSingle();
 if(lookupError)return fail("Không kiểm tra được giới hạn ticket. Vui lòng thử lại.",500);
 if(existing)return fail("IP này đang có một ticket chưa đóng. Hãy tiếp tục trao đổi tại ticket hiện tại.",409);
 const token=randomBytes(32).toString("hex");
 const {data:ticket,error}=await db.from("support_tickets").insert({public_token_hash:hashToken(token),ip_hash:ip,requester_name:name,requester_email:email,product_name:product,category:str(b.category,40)||"other",subject,status:"open"}).select("id").single();
 if(error){if(error.code==="23505")return fail("IP này đã có một ticket chưa đóng. Hãy mở ticket hiện tại để tiếp tục.",409);return fail("Không tạo được ticket. Vui lòng thử lại.",500);}
 const {error:messageError}=await db.from("support_ticket_messages").insert({ticket_id:ticket.id,sender_type:"customer",sender_name:name,body});
 if(messageError){await db.from("support_tickets").delete().eq("id",ticket.id);return fail("Không lưu được nội dung ticket.",500);}
 const url=new URL("/support/ticket/"+ticket.id,req.nextUrl.origin);url.searchParams.set("token",token);
 return NextResponse.json({ok:true,ticket_id:ticket.id,ticket_url:url.toString()},{status:201});
}
