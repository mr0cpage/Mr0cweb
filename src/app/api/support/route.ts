import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
export const dynamic="force-dynamic";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
const str=(v:unknown,n=6000)=>typeof v==="string"?v.trim().slice(0,n):"";

export async function GET(req:NextRequest){
 const g=await requireAdmin("support.manage");if(g.response)return g.response;
 const db=g.admin!.db,id=str(req.nextUrl.searchParams.get("ticket_id"),80);
 if(req.nextUrl.searchParams.get("members")==="1"){
  const {data,error}=await db.from("manager_subaccounts").select("user_id,display_name,admin_tag").eq("active",true).contains("permissions",["support.manage"]).order("display_name");
  if(error)return fail(error.message,500);return NextResponse.json({members:data||[]});
 }
 if(id){const {data:messages,error}=await db.from("support_ticket_messages").select("id,sender_type,sender_name,body,created_at").eq("ticket_id",id).order("created_at");if(error)return fail(error.message,500);return NextResponse.json({messages:messages||[]});}
 const {data,error}=await db.from("support_tickets").select("id,requester_name,requester_email,product_name,category,subject,status,assigned_to,created_at,updated_at,closed_at").order("updated_at",{ascending:false}).limit(300);
 if(error)return fail(error.message,500);return NextResponse.json({tickets:data||[]});
}

export async function POST(req:NextRequest){
 const b=await req.json().catch(()=>({})),action=str(b.action,30),id=str(b.ticket_id,80);
 if(action==="reply"){
  const g=await requireAdmin("support.chat");if(g.response)return g.response;
  if(!id)return fail("Thiếu ticket ID.");
  const db=g.admin!.db,{data:ticket,error:findError}=await db.from("support_tickets").select("id,status").eq("id",id).maybeSingle();
  if(findError||!ticket)return fail("Không tìm thấy ticket.",404);
  const body=str(b.message);if(body.length<2)return fail("Tin nhắn quá ngắn.");if(ticket.status==="closed")return fail("Ticket đã đóng.");
  const profile=g.admin!.profile;const sender=profile?.display_name||(g.admin!.user.user_metadata?.full_name as string)||"Modder Support";
  const {error}=await db.from("support_ticket_messages").insert({ticket_id:id,sender_type:"staff",sender_user_id:g.admin!.user.id,sender_name:sender,body});
  if(error)return fail("Không gửi được phản hồi.",500);
  await db.from("support_tickets").update({status:"waiting_customer",updated_at:new Date().toISOString()}).eq("id",id);
  return NextResponse.json({ok:true});
 }
 const g=await requireAdmin("support.manage");if(g.response)return g.response;
 const db=g.admin!.db;if(!id)return fail("Thiếu ticket ID.");
 const {data:ticket,error:findError}=await db.from("support_tickets").select("id,status,requester_name").eq("id",id).maybeSingle();
 if(findError||!ticket)return fail("Không tìm thấy ticket.",404);
 if(action==="status"){
  const status=str(b.status,30);if(!["open","in_progress","waiting_customer","closed"].includes(status))return fail("Trạng thái không hợp lệ.");
  const {error}=await db.from("support_tickets").update({status,updated_at:new Date().toISOString(),closed_at:status==="closed"?new Date().toISOString():null}).eq("id",id);
  if(error)return fail(error.message,500);return NextResponse.json({ok:true});
 }
 if(action==="assign"){
  const assigned_to=str(b.assigned_to,80)||null;
  if(assigned_to){const {data:assignee}=await db.from("manager_subaccounts").select("user_id").eq("user_id",assigned_to).eq("active",true).contains("permissions",["support.manage"]).maybeSingle();if(!assignee)return fail("Người được giao chưa có quyền Ticket Support.",400);}
  const {error}=await db.from("support_tickets").update({assigned_to,updated_at:new Date().toISOString()}).eq("id",id);
  if(error)return fail(error.message,500);return NextResponse.json({ok:true});
 }
 return fail("Thao tác không hợp lệ.");
}

export async function DELETE(req:NextRequest){
 const g=await requireAdmin("support.delete");if(g.response)return g.response;
 const id=str(req.nextUrl.searchParams.get("ticket_id"),80);if(!id)return fail("Thiếu ticket ID.");
 const db=g.admin!.db;
 const {data:ticket,error:findError}=await db.from("support_tickets").select("id,subject,requester_name").eq("id",id).maybeSingle();
 if(findError||!ticket)return fail("Không tìm thấy ticket.",404);
 const {error:messagesError}=await db.from("support_ticket_messages").delete().eq("ticket_id",id);
 if(messagesError)return fail("Không thể xóa nội dung hội thoại; ticket vẫn được giữ nguyên.",500);
 const {error:ticketError}=await db.from("support_tickets").delete().eq("id",id);
 if(ticketError)return fail("Không thể xóa ticket.",500);
 await db.from("admin_activity_logs").insert({action:"delete",entity_type:"support_ticket",entity_id:id,summary:"Xóa vĩnh viễn ticket: "+str(ticket.subject,120)+" · "+str(ticket.requester_name,80),actor_id:g.admin!.user.id});
 return NextResponse.json({ok:true});
}
