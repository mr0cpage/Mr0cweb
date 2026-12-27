import { NextRequest,NextResponse } from "next/server";
import { createAuthClient,createServiceClient } from "@/lib/supabase/server";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const auth=await createAuthClient();
 const {data:{user},error}=await auth.auth.getUser();
 if(error||!user)return NextResponse.json({error:"Vui lòng đăng nhập."},{status:401});
 const body=await request.json().catch(()=>({}));
 const deviceId=typeof body.device_id==="string"?body.device_id:"";
 if(!/^[0-9a-f-]{36}$/i.test(deviceId))return NextResponse.json({error:"ID thiết bị không hợp lệ."},{status:400});
 const db=createServiceClient();
 const {data:device}=await db.from("manager_auth_devices").select("id,user_id,device_id_hash").eq("id",deviceId).eq("user_id",user.id).maybeSingle();
 if(!device)return NextResponse.json({error:"Không tìm thấy thiết bị."},{status:404});
 const revokedAt=new Date().toISOString();
 await db.from("manager_auth_devices").update({revoked_at:revokedAt}).eq("id",device.id);
 await db.from("manager_ssh_sessions").update({revoked_at:revokedAt}).eq("user_id",user.id).eq("key_fingerprint","DEVICE:"+device.device_id_hash).is("revoked_at",null);
 await db.from("manager_ssh_sessions").update({revoked_at:revokedAt}).eq("user_id",user.id).eq("device_id_hash",device.device_id_hash).is("revoked_at",null);
 return NextResponse.json({ok:true});
}
