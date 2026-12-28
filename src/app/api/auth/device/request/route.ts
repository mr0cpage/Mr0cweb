import { createHash, createHmac, randomInt } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { findAuthUserByEmail } from "@/lib/resetKeyService";
import nodemailer from "nodemailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0,max) : "";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const deviceHash = (v: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY as string).update(v.toLowerCase()).digest("hex");
const validDeviceId = (v: string) => /^MR0C-[A-F0-9]{36}$/.test(v.toUpperCase());
const lower = "abcdefghjkmnpqrstuvwxyz";
const upper = "ABCDEFGHJKMNPQRSTUVWXYZ";
const digits = "23456789";
const symbols = Array.from("@!#₫%^&*_-+=?");
function makeOtp() {
  const pick = (pool: string[]) => pool[randomInt(pool.length)];
  const chars = [pick(Array.from(lower)), pick(Array.from(upper)), pick(Array.from(digits)), pick(symbols)];
  const all = Array.from(lower + upper + digits + symbols);
  while (chars.length < 12) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

export async function POST(request: NextRequest) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({error:"Server chưa cấu hình SUPABASE_SERVICE_ROLE_KEY."},{status:503});
  const body = await request.json().catch(() => ({}));
  const role = body.role === "server" ? "server" : body.role === "owner" ? "owner" : "";
  const email = clean(body.email,254).toLowerCase();
  const username = clean(body.username,32).toLowerCase();
  const deviceId = clean(body.device_id,400).toLowerCase().replace(/\s+/g," ");
  const deviceLabel = clean(body.device_label,80);
  if (!role || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validDeviceId(deviceId)) {
    return NextResponse.json({error:"Vai trò, Gmail hoặc mã thiết bị MR0C không hợp lệ."},{status:400});
  }
  if (!process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD) {
    return NextResponse.json({error:"Chưa cấu hình SMTP_USER và SMTP_APP_PASSWORD trên Vercel để gửi mã OTP."},{status:503});
  }
  const deliveryEmail=(process.env.MR0C_ROOT_AUTH_EMAIL||"").trim().toLowerCase();
  if(!deliveryEmail || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(deliveryEmail))
    return NextResponse.json({error:"Chưa cấu hình MR0C_ROOT_AUTH_EMAIL là Gmail Server Owner."},{status:503});
  const db=createServiceClient();
  const since=new Date(Date.now()-10*60_000).toISOString();
  const ip=request.headers.get("x-real-ip")||request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";
  const ipHash=hash((process.env.SUPABASE_SERVICE_ROLE_KEY||"mroc")+"|"+ip);
  const {count:ipCount}=await db.from("manager_device_auth_requests").select("id",{count:"exact",head:true}).eq("ip_hash",ipHash).gte("created_at",since);
  if((ipCount||0)>=15)return NextResponse.json({error:"Quá nhiều yêu cầu từ mạng này. Thử lại sau 10 phút."},{status:429});
  const {count}=await db.from("manager_device_auth_requests").select("id",{count:"exact",head:true}).eq("device_id_hash",deviceHash(deviceId)).gte("created_at",since);
  if((count||0)>=5)return NextResponse.json({error:"Thiết bị đã yêu cầu quá nhiều mã. Thử lại sau 10 phút."},{status:429});

  let userId="";
  let accountEmail="";
  if(role==="server"){
    accountEmail=(process.env.MR0C_ROOT_AUTH_EMAIL||"").trim().toLowerCase();
    if(!accountEmail||email!==accountEmail)return NextResponse.json({error:"Gmail phải trùng email Server Owner đã cấu hình."},{status:403});
    const {user:root,error}=await findAuthUserByEmail(db,accountEmail);
    if(error)return NextResponse.json({error:"Không kiểm tra được tài khoản Server Owner."},{status:500});
    if(!root||root.app_metadata?.role!=="admin")return NextResponse.json({error:"Không tìm thấy tài khoản Server Owner hợp lệ."},{status:403});
    userId=root.id;
  }else{
    if(!/^[a-z0-9._-]{3,32}$/.test(username))return NextResponse.json({error:"Nhập username Owner hợp lệ."},{status:400});
    const {data:owner}=await db.from("manager_owner_accounts").select("user_id,auth_email,active").eq("username",username).eq("active",true).maybeSingle();
    if(!owner)return NextResponse.json({error:"Không tìm thấy Owner hoặc tài khoản đã khóa."},{status:404});
    accountEmail=(owner.auth_email||"").trim().toLowerCase();
    if(!accountEmail)return NextResponse.json({error:"Owner chưa được gắn Gmail. Server Owner cần cập nhật Gmail trong Quản lý Owner."},{status:409});
    if(email!==accountEmail)return NextResponse.json({error:"Gmail không khớp email đã đăng ký cho Owner."},{status:403});
    userId=owner.user_id;
  }

  const dHash=deviceHash(deviceId);
  const {data:enrollment}=await db.from("manager_device_enrollment_codes")
    .select("id,status,claimed_user_id,claimed_role,claimed_email,expires_at")
    .eq("code_hash",hash(deviceId.toUpperCase())).maybeSingle();
  if(!enrollment || new Date(enrollment.expires_at).getTime()<=Date.now())
    return NextResponse.json({error:"Mã thiết bị không tồn tại hoặc đã hết hạn."},{status:404});
  const alreadyClaimed=enrollment.status==="claimed" && enrollment.claimed_user_id===userId && enrollment.claimed_role===role && enrollment.claimed_email===email;
  // Server Owner bootstrap: the configured root account can claim its own website-issued
  // pending code. Requiring dashboard approval here would deadlock first-time login.
  // Owner accounts still require explicit approval by Server Owner.
  const canClaimPendingServer=role==="server" && enrollment.status==="pending";
  const canClaimApproved=enrollment.status==="approved";
  if(!alreadyClaimed && !canClaimPendingServer && !canClaimApproved)
    return NextResponse.json({error:role==="server" ? "Mã thiết bị đã bị từ chối/thu hồi hoặc không còn khả dụng." : "Mã thiết bị đang chờ Server Owner duyệt hoặc đã bị từ chối/thu hồi."},{status:403});
  if(canClaimPendingServer || canClaimApproved){
    const {data:claimed}=await db.from("manager_device_enrollment_codes").update({
      status:"claimed",claimed_at:new Date().toISOString(),claimed_user_id:userId,
      claimed_role:role,claimed_email:email,claimed_username:role==="owner"?username:null,
      device_label:deviceLabel||null
    }).eq("id",enrollment.id).eq("status",enrollment.status).select("id").maybeSingle();
    if(!claimed)return NextResponse.json({error:"Mã vừa được sử dụng hoặc thay đổi trạng thái. Thử lại."},{status:409});
  }
  const {data:existing}=await db.from("manager_auth_devices").select("id,user_id,role,revoked_at").eq("device_id_hash",dHash).maybeSingle();
  if(existing&&(existing.user_id!==userId||existing.role!==role||existing.revoked_at))return NextResponse.json({error:"Device ID đã được gắn với tài khoản khác hoặc đã bị thu hồi."},{status:403});

  const recent=new Date(Date.now()-60_000).toISOString();
  const {count:emailCount}=await db.from("manager_device_auth_requests").select("id",{count:"exact",head:true}).eq("email",deliveryEmail).gte("created_at",recent);
  if((emailCount||0)>=3)return NextResponse.json({error:"Gmail nhận quá nhiều mã trong thời gian ngắn."},{status:429});

  const code=makeOtp();
  const expiresAt=new Date(Date.now()+5*60_000).toISOString();
  const {data:row,error:insertError}=await db.from("manager_device_auth_requests").insert({
    role,user_id:userId,username:role==="owner"?username:null,email,device_id_hash:dHash,device_label:deviceLabel||null,ip_hash:ipHash,
    code_hash:hash(rowCode(code,dHash)),expires_at:expiresAt
  }).select("id").single();
  if(insertError||!row)return NextResponse.json({error:"Không tạo được yêu cầu xác thực."},{status:500});

  const transporter=nodemailer.createTransport({
    host:"smtp.gmail.com",port:465,secure:true,
    auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_APP_PASSWORD}
  });
  const safeDevice=(deviceLabel||"Android/Termux").replace(/[&<>"]/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]||c));
  try {
    await transporter.sendMail({
      from:`MR0C Manager <${process.env.SMTP_USER}>`,
      to:deliveryEmail,
      subject:"MR0C Manager — mã đăng nhập 12 ký tự",
      text:"Mã xác minh MR0C Manager của bạn là: "+code+"\n\nMã hết hạn sau 5 phút. Thiết bị: "+(deviceLabel||"Android/Termux")+". Nếu bạn không yêu cầu, hãy bỏ qua email này.",
      html:"<div style='font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #ddd;border-radius:12px'><h2>MR0C Manager</h2><p>Mã đăng nhập 12 ký tự (gửi về hộp thư Server Owner):</p><div style='font-size:32px;font-weight:700;letter-spacing:8px;padding:16px;background:#f3f4f6;border-radius:8px'>"+code+"</div><p>Mã hết hạn sau 5 phút. Tài khoản yêu cầu: "+email+"</p><p style='color:#666'>Thiết bị: "+safeDevice+". Nếu bạn không yêu cầu, hãy bỏ qua email này.</p></div>"
    });
  } catch (error) {
    await db.from("manager_device_auth_requests").delete().eq("id",row.id);
    console.error("MR0C Gmail SMTP delivery failed:",error);
    return NextResponse.json({error:"Gửi OTP qua Gmail thất bại. Kiểm tra SMTP_USER và App Password."},{status:502});
  } finally { transporter.close(); }
  return NextResponse.json({ok:true,request_id:row.id,expires_at:expiresAt,message:"Đã gửi mã đăng nhập đến Gmail Server Owner."});
}

function rowCode(code:string, device:string){return device+"|"+code;}
