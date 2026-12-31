import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic="force-dynamic";
const hash=(value:string)=>createHash("sha256").update(value.trim().toUpperCase()).digest("hex");

export async function GET(){
 const gate=await requireAdmin();
 if(gate.response)return gate.response;
 const {data,error}=await gate.admin!.db.from("manager_device_enrollment_codes")
  .select("id,code_hint,status,device_label,created_at,expires_at,approved_at,claimed_at,claimed_role,claimed_email,claimed_username")
  .order("created_at",{ascending:false}).limit(200);
 if(error)return NextResponse.json({error:"Không tải được danh sách mã thiết bị."},{status:500});
 return NextResponse.json({codes:data||[]});
}
export async function PATCH(request:NextRequest){
 const gate=await requireAdmin();
 if(gate.response)return gate.response;
 const body=await request.json().catch(()=>({}));
 const id=typeof body.id==="string"?body.id:"";
 const action=body.action==="approve"?"approved":body.action==="reject"?"rejected":body.action==="revoke"?"revoked":"";
 if(!/^[0-9a-f-]{36}$/i.test(id)||!action)return NextResponse.json({error:"Yêu cầu không hợp lệ."},{status:400});
 const db=gate.admin!.db;
 const {data:row,error:findError}=await db.from("manager_device_enrollment_codes").select("id,status").eq("id",id).maybeSingle();
 if(findError||!row)return NextResponse.json({error:"Không tìm thấy mã thiết bị."},{status:404});
 if(row.status==="claimed")return NextResponse.json({error:"Mã đã được sử dụng để đăng ký thiết bị."},{status:409});
 const update:Record<string,unknown>={status:action};
 if(action==="approved"){update.approved_at=new Date().toISOString();update.approved_by=gate.admin!.user.id;}
 const {error}=await db.from("manager_device_enrollment_codes").update(update).eq("id",id);
 if(error)return NextResponse.json({error:"Không cập nhật được trạng thái mã."},{status:500});
 await db.from("admin_activity_logs").insert({action:"update",entity_type:"device_enrollment",entity_id:id,summary:"Cập nhật mã thiết bị: "+action,actor_id:gate.admin!.user.id});
 return NextResponse.json({ok:true,status:action});
}
