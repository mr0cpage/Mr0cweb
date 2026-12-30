import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { parseEd25519PublicKey } from "@/lib/ssh";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
const deviceHash=(v:string)=>createHmac("sha256",process.env.SUPABASE_SERVICE_ROLE_KEY as string).update(v.toLowerCase().replace(/\s+/g," ").trim()).digest("hex");

export async function POST(request:NextRequest){
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({error:"Server chưa cấu hình SUPABASE_SERVICE_ROLE_KEY."},{status:503});
 const body=await request.json().catch(()=>({}));
 const requestId=typeof body.request_id==="string"?body.request_id:"";
 const code=typeof body.code==="string"?body.code.trim():"";
 const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
 const role=body.role==="server"?"server":body.role==="owner"?"owner":"";
 const deviceId=typeof body.device_id==="string"?body.device_id.trim().toLowerCase().replace(/\s+/g," "):"";
 const sshPublicKey=typeof body.ssh_public_key==="string"?body.ssh_public_key.trim().slice(0,2000):"";
 if((requestId&&!/^[0-9a-f-]{36}$/i.test(requestId))||!/^[a-zA-Z0-9@!#₫%^&*_+=?,-]{12}$/.test(code)||!/^([^\s@]+)@([^\s@]+)\.([^\s@]+)$/.test(email)||!role||!/^MR0C-[A-F0-9]{36}$/i.test(deviceId))
  return NextResponse.json({error:"Request ID, Gmail, vai trò, mã 12 ký tự hoặc mã thiết bị không hợp lệ."},{status:400});
 const db=createServiceClient(),dHash=deviceHash(deviceId);
 let lookup=db.from("manager_device_auth_requests").select("id,role,user_id,username,email,device_id_hash,device_label,code_hash,expires_at,attempts,used_at")
  .eq("device_id_hash",dHash).eq("email",email).eq("role",role).is("used_at",null).gt("expires_at",new Date().toISOString());
 if(requestId)lookup=lookup.eq("id",requestId);
 const {data:rows,error}=await lookup.order("created_at",{ascending:false}).limit(1);
 const row=rows?.[0];
 if(error||!row||row.device_id_hash!==dHash)
  return NextResponse.json({error:"Không tìm thấy yêu cầu xác minh còn hiệu lực cho Gmail và thiết bị này."},{status:410});
 if(row.attempts>=5)return NextResponse.json({error:"Đã nhập sai quá số lần cho phép. Hãy gửi mã mới."},{status:429});
 const expected=Buffer.from(row.code_hash,"hex"),actual=Buffer.from(hash(dHash+"|"+code),"hex");
 if(expected.length!==actual.length||!timingSafeEqual(expected,actual)){
  await db.from("manager_device_auth_requests").update({attempts:row.attempts+1}).eq("id",row.id).eq("attempts",row.attempts);
  return NextResponse.json({error:"Mã xác minh không đúng."},{status:401});
 }
 const {data:consumed}=await db.from("manager_device_auth_requests").update({used_at:new Date().toISOString()}).eq("id",row.id).is("used_at",null).gt("expires_at",new Date().toISOString()).select("id").maybeSingle();
 if(!consumed)return NextResponse.json({error:"Mã đã được sử dụng."},{status:409});

 const {data:userData,error:userError}=await db.auth.admin.getUserById(row.user_id);
 if(userError||!userData.user)return NextResponse.json({error:"Tài khoản không còn tồn tại."},{status:404});
 if(row.role==="owner"){
  const {data:owner}=await db.from("manager_owner_accounts").select("active,auth_email").eq("user_id",row.user_id).maybeSingle();
  if(!owner?.active||owner.auth_email?.toLowerCase()!==row.email.toLowerCase())return NextResponse.json({error:"Owner đã bị khóa hoặc Gmail đã thay đổi."},{status:403});
 }else if(userData.user.app_metadata?.role!=="admin"||userData.user.email?.toLowerCase()!==(process.env.MR0C_ROOT_AUTH_EMAIL||"").toLowerCase()){
  return NextResponse.json({error:"Tài khoản Server Owner không hợp lệ."},{status:403});
 }
 let parsedSshKey;
 try { parsedSshKey=parseEd25519PublicKey(sshPublicKey); }
 catch { return NextResponse.json({error:"Public Key Ed25519 không hợp lệ. Hãy sao chép lại từ Termux."},{status:400}); }
 if(!parsedSshKey)return NextResponse.json({error:"Hãy dán Public Key Ed25519 lấy từ mục Public Key Viewer trong Termux."},{status:400});
 const sshUsername=row.role==="server"?"server":(row.username||"").toLowerCase();
 if(row.role==="owner"&&!sshUsername)return NextResponse.json({error:"Không xác định được username Owner để đăng ký SSH Key."},{status:400});
 const {data:oldSshKey}=await db.from("manager_ssh_keys").select("id,revoked_at,active")
  .eq("user_id",row.user_id).eq("role",row.role).eq("fingerprint",parsedSshKey.fingerprint).maybeSingle();
 if(oldSshKey&&(oldSshKey.revoked_at||!oldSshKey.active))return NextResponse.json({error:"Bạn đang log lậu. SSH Key cũ đã bị thu hồi và không thể đăng ký lại."},{status:403});
 if(!oldSshKey){
  const {error:sshKeyError}=await db.from("manager_ssh_keys").insert({
   user_id:row.user_id,role:row.role,username:sshUsername,public_key:parsedSshKey.normalized,
   fingerprint:parsedSshKey.fingerprint,active:true
  });
  if(sshKeyError)return NextResponse.json({error:"Không thể đăng ký Public Key SSH."},{status:500});
 }
 if(row.role==="owner"){
  await db.from("manager_owner_accounts").update({
   ssh_public_key:parsedSshKey.normalized,ssh_fingerprint:parsedSshKey.fingerprint
  }).eq("user_id",row.user_id).is("ssh_fingerprint",null);
 }
 const {data:existingDevice}=await db.from("manager_auth_devices").select("id,user_id,role,revoked_at").eq("device_id_hash",dHash).maybeSingle();
 if(existingDevice&&(existingDevice.user_id!==row.user_id||existingDevice.role!==row.role||existingDevice.revoked_at)){
  return NextResponse.json({error:"Device ID đã được gắn với tài khoản khác hoặc đã bị thu hồi."},{status:403});
 }
 const {data:device,error:deviceError}=await db.from("manager_auth_devices").upsert({
  user_id:row.user_id,role:row.role,device_id_hash:dHash,device_label:row.device_label,last_seen_at:new Date().toISOString(),revoked_at:null
 },{onConflict:"device_id_hash"}).select("id").single();
 if(deviceError||!device)return NextResponse.json({error:"Không thể đăng ký thiết bị."},{status:500});
 const authEmail=row.role==="server"?process.env.MR0C_ROOT_AUTH_EMAIL!:row.user_id?userData.user.email||"": "";
 const {data:link,error:linkError}=await db.auth.admin.generateLink({type:"magiclink",email:authEmail});
 const tokenHash=link?.properties?.hashed_token;
 if(linkError||!tokenHash)return NextResponse.json({error:"Không tạo được phiên đăng nhập Supabase."},{status:500});
 const grantToken=randomBytes(32).toString("base64url"),grantHash=hash(grantToken),fingerprint=parsedSshKey.fingerprint;
 const monitorToken=randomBytes(32).toString("base64url"),monitorTokenHash=hash(monitorToken);
 const {error:grantError}=await db.from("manager_ssh_login_grants").insert({
  token_hash:grantHash,monitor_token_hash:monitorTokenHash,device_id_hash:dHash,user_id:row.user_id,role:row.role,key_fingerprint:fingerprint,expires_at:new Date(Date.now()+120_000).toISOString()
 });
 if(grantError)return NextResponse.json({error:"Không tạo được phiên đăng nhập."},{status:500});
 return NextResponse.json({ok:true,token_hash:tokenHash,type:"magiclink",grant_token:grantToken,monitor_token:monitorToken,device_id:device.id});
}
