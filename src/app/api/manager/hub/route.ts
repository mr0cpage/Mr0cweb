import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { randomInt } from "node:crypto";
export const dynamic = "force-dynamic";
const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0,max) : "";
const codeChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeCode(prefix: string) { let s=""; for(let i=0;i<10;i++) s+=codeChars[randomInt(codeChars.length)]; return prefix+s; }
function validDate(v: unknown) { if(!v) return null; const d=new Date(String(v)); return Number.isFinite(d.getTime())?d.toISOString():null; }

export async function GET(req: NextRequest) {
 const gate=await requireAdmin("keys.manage"); if(gate.response)return gate.response;
 if (gate.admin!.role === "subadmin") {
  return NextResponse.json({error:"Modder không được truy cập dữ liệu tổng hợp toàn hệ thống."},{status:403});
 }
 const db=gate.admin!.db, section=req.nextUrl.searchParams.get("section")||"all";
 const result: Record<string,unknown>={};
 if(section==="all"||section==="gifts"){
  const {data,error}=await db.from("mroc_gift_codes").select("id,code,title,product_ids,duration_seconds,is_permanent,device_limit,max_uses,used_count,expires_at,is_active,created_at").order("created_at",{ascending:false}).limit(100);
  if(error)return NextResponse.json({error:error.message},{status:500}); result.gifts=data||[];
 }
 if(section==="all"||section==="referrals"){
  const {data,error}=await db.from("mroc_referral_codes").select("id,code,label,is_active,max_uses,used_count,expires_at,created_at").order("created_at",{ascending:false}).limit(100);
  if(error)return NextResponse.json({error:error.message},{status:500}); result.referrals=data||[];
 }
 if(section==="all"||section==="events"){
  const {data,error}=await db.from("mroc_events").select("*").order("created_at",{ascending:false}).limit(100);
  if(error)return NextResponse.json({error:error.message},{status:500}); result.events=data||[];
 }
 if(section==="all"||section==="news"){
  const {data,error}=await db.from("manager_announcements").select("id,title,content,kind,status,product_ids,starts_at,ends_at,created_at").order("created_at",{ascending:false}).limit(100);
  if(error)return NextResponse.json({error:error.message},{status:500}); result.news=data||[];
 }
 if(section==="all"||section==="analytics"){
  const counts=await Promise.all([
   db.from("license_keys").select("id",{count:"exact",head:true}),
   db.from("license_keys").select("id",{count:"exact",head:true}).eq("status","active"),
   db.from("license_devices").select("id",{count:"exact",head:true}).eq("revoked",false),
   db.from("products").select("id",{count:"exact",head:true}),
   db.from("mroc_gift_redemptions").select("id",{count:"exact",head:true}),
   db.from("support_tickets").select("id",{count:"exact",head:true}).neq("status","closed")
  ]);
  result.analytics={keys:counts[0].count||0,activeKeys:counts[1].count||0,devices:counts[2].count||0,products:counts[3].count||0,giftRedemptions:counts[4].count||0,openTickets:counts[5].count||0};
 }
 if(section==="all"||section==="profile"){
  const u=gate.admin!.user, p=gate.admin!.profile;
  result.profile={id:u.id,display_name:p?.display_name||u.user_metadata?.full_name||u.email||"Owner",tag:p?.admin_tag||"OWNER",role:gate.admin!.role,created_at:u.created_at};
 }
 return NextResponse.json(result);
}

export async function POST(req:NextRequest) {
 const gate=await requireAdmin("keys.manage"); if(gate.response)return gate.response;
 if (gate.admin!.role === "subadmin") {
  return NextResponse.json({error:"Modder không được quản lý dữ liệu tổng hợp toàn hệ thống."},{status:403});
 }
 const db=gate.admin!.db, b=await req.json().catch(()=>({}));
 const action=clean(b.action,40);
 if(action==="gift"){
  const title=clean(b.title,100), products=Array.isArray(b.product_ids)?[...new Set(b.product_ids.filter((x:unknown)=>typeof x==="string"&&/^[a-z0-9_-]{2,64}$/i.test(x)).map((x:string)=>x.toLowerCase()))]:[];
  const permanent=b.is_permanent===true, duration=Number(b.duration_seconds), max=Number(b.max_uses), limit=Number(b.device_limit);
  if(!title||!products.length||(!permanent&&(!Number.isSafeInteger(duration)||duration<60))||!Number.isInteger(max)||max<1||max>100000||!Number.isInteger(limit)||limit<1||limit>100)return NextResponse.json({error:"Thông tin mã quà tặng không hợp lệ."},{status:400});
  const {data:valid}=await db.from("products").select("product_id").in("product_id",products).eq("is_active",true);
  if((valid||[]).length!==products.length)return NextResponse.json({error:"Có sản phẩm không tồn tại hoặc đang tắt."},{status:400});
  const code=makeCode("MR0C-GIFT-");
  const {data,error}=await db.from("mroc_gift_codes").insert({code,title,product_ids:products,is_permanent:permanent,duration_seconds:permanent?null:duration,device_limit:limit,max_uses:max,expires_at:validDate(b.expires_at),created_by:gate.admin!.user.id}).select("*").single();
  if(error)return NextResponse.json({error:error.message},{status:500}); return NextResponse.json({item:data});
 }
 if(action==="referral"){
  const label=clean(b.label,100), max=b.max_uses?Number(b.max_uses):null;
  if(max!==null&&(!Number.isInteger(max)||max<1||max>100000))return NextResponse.json({error:"Giới hạn lượt không hợp lệ."},{status:400});
  const {data,error}=await db.from("mroc_referral_codes").insert({code:makeCode("MR0C-REF-"),label,max_uses:max,expires_at:validDate(b.expires_at),created_by:gate.admin!.user.id}).select("*").single();
  if(error)return NextResponse.json({error:error.message},{status:500}); return NextResponse.json({item:data});
 }
 if(action==="event"){
  const title=clean(b.title,160),description=clean(b.description,4000),reward=clean(b.reward_text,500),starts=validDate(b.starts_at),ends=validDate(b.ends_at);
  if(!title)return NextResponse.json({error:"Tên sự kiện không được trống."},{status:400});
  if(b.starts_at&&!starts||b.ends_at&&!ends||(starts&&ends&&ends<=starts))return NextResponse.json({error:"Thời gian sự kiện không hợp lệ."},{status:400});
  const {data,error}=await db.from("mroc_events").insert({title,description,reward_text:reward,starts_at:starts,ends_at:ends,status:b.publish===true?"published":"draft",created_by:gate.admin!.user.id}).select("*").single();
  if(error)return NextResponse.json({error:error.message},{status:500}); return NextResponse.json({item:data});
 }
 if(action==="news"||action==="notification"){
  const title=clean(b.title,160),content=clean(b.content,12000);
  if(!title||!content)return NextResponse.json({error:"Cần nhập tiêu đề và nội dung."},{status:400});
  const kind=action==="notification"?"info":(["info","update","event"].includes(b.kind)?b.kind:"info");
  const {data,error}=await db.from("manager_announcements").insert({title,content,kind,status:b.publish===false?"draft":"published",product_ids:[],created_by:gate.admin!.user.id,starts_at:validDate(b.starts_at),ends_at:validDate(b.ends_at)}).select("*").single();
  if(error)return NextResponse.json({error:error.message},{status:500}); return NextResponse.json({item:data});
 }
 return NextResponse.json({error:"Hành động không được hỗ trợ."},{status:400});
}

export async function PATCH(req:NextRequest) {
 const gate=await requireAdmin("keys.manage"); if(gate.response)return gate.response;
 if (gate.admin!.role === "subadmin") {
  return NextResponse.json({error:"Modder không được quản lý dữ liệu tổng hợp toàn hệ thống."},{status:403});
 }
 const b=await req.json().catch(()=>({})), id=clean(b.id,80), type=clean(b.type,20), active=b.is_active;
 if(!id)return NextResponse.json({error:"Thiếu ID."},{status:400});
 const table=type==="gift"?"mroc_gift_codes":type==="referral"?"mroc_referral_codes":type==="event"?"mroc_events":"manager_announcements";
 const patch:any={};
 if(typeof active==="boolean")patch.is_active=active;
 if(type==="event"&&["draft","published","archived"].includes(b.status))patch.status=b.status;
 if(type==="news"&&["draft","published","archived"].includes(b.status))patch.status=b.status;
 if(!Object.keys(patch).length)return NextResponse.json({error:"Không có thay đổi hợp lệ."},{status:400});
 const {data,error}=await gate.admin!.db.from(table).update(patch).eq("id",id).select("id").maybeSingle();
 if(error)return NextResponse.json({error:error.message},{status:500}); if(!data)return NextResponse.json({error:"Không tìm thấy mục."},{status:404});
 return NextResponse.json({ok:true});
}
