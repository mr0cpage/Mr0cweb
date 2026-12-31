import { NextRequest, NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { requireAdmin } from "@/lib/admin";
import { canAccessProductIds } from "@/lib/product-access";

export const dynamic = "force-dynamic";
const fail = (error:string,status=400) => NextResponse.json({error},{status});

function isPublicAddress(ip:string) {
  const version=isIP(ip);
  if(version===4) {
    const p=ip.split(".").map(Number);
    const [a,b]=p;
    return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===192&&b===0||a===198&&(b===18||b===19)||a===198&&b===51||a===203&&b===0);
  }
  if(version===6) {
    const first=parseInt(ip.split(":")[0]||"0",16);
    return first>=0x2000&&first<=0x3fff&&!ip.toLowerCase().startsWith("2001:db8:");
  }
  return false;
}
async function safeHealthUrl(raw:string) {
  let url:URL;
  try { url=new URL(raw); } catch { throw new Error("Health URL không hợp lệ."); }
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||!url.hostname||isIP(url.hostname)) throw new Error("Chỉ chấp nhận URL HTTPS công khai, không chứa thông tin đăng nhập, query hoặc IP trực tiếp.");
  const host=url.hostname.toLowerCase();
  if(host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal")||host.endsWith(".test")) throw new Error("Tên máy chủ nội bộ không được phép.");
  const records=await lookup(host,{all:true,verbatim:true});
  if(!records.length||records.some(r=>!isPublicAddress(r.address))) throw new Error("Health URL phải trỏ tới máy chủ có địa chỉ IP công khai.");
  return url;
}

export async function GET(req:NextRequest) {
  const view=req.nextUrl.searchParams.get("view")||"approvals";
  const permission=view==="security"?"security.view":view==="products"?"products.view":"approvals.request";
  const gate=await requireAdmin(permission);
  if(gate.response)return gate.response;
  const db=gate.admin!.db,userId=gate.admin!.user.id,isServerOwner=gate.admin!.role==="owner";
  if(view==="approvals") {
    let q=db.from("admin_approval_requests").select("id,action_type,summary,payload,status,requested_by,reviewed_by,reviewed_at,created_at,requester_role,requester_name,request_note,rejection_reason,review_note").order("created_at",{ascending:false}).limit(200);
    if(!isServerOwner)q=q.eq("requested_by",userId);
    const {data,error}=await q;
    if(error)return fail("Không tải được danh sách yêu cầu duyệt.",500);
    return NextResponse.json({rows:data||[]});
  }
  if(view==="security") {
    let q=db.from("security_events").select("id,event_type,severity,summary,actor_id,created_at").order("created_at",{ascending:false}).limit(200);
    if(!isServerOwner)q=q.eq("actor_id",userId);
    const {data,error}=await q;
    if(error)return fail("Không tải được nhật ký bảo mật.",500);
    return NextResponse.json({rows:data||[]});
  }
  if(view==="products") {
    const {data:items,error}=await db.from("products").select("id,product_id,name,current_version,is_active,health_check_url,health_status,health_checked_at,health_http_status,health_last_error").order("name",{ascending:true});
    if(error)return fail("Không tải được sản phẩm.",500);
    const visibleItems = (items || []).filter((item: any) =>
      canAccessProductIds(gate.admin!, [String(item.product_id || "")])
    );
    const ids=visibleItems.map((x:any)=>x.product_id);
    const [releases,events]=await Promise.all([
      ids.length?db.from("product_releases").select("product_id,version,is_latest").in("product_id",ids).eq("is_latest",true):Promise.resolve({data:[],error:null}),
      ids.length?db.from("security_events").select("summary,severity,created_at,details").eq("event_type","product_health_check").order("created_at",{ascending:false}).limit(100):Promise.resolve({data:[],error:null})
    ]);
    const latest=new Map((releases.data||[]).map((r:any)=>[r.product_id,r.version]));
    const products=visibleItems.map((p:any)=>({...p,latest_release:latest.get(p.product_id)||null,recent_errors:(events.data||[]).filter((e:any)=>e.details?.product_id===p.product_id&&e.severity!=="info").slice(0,3).map((e:any)=>({summary:e.summary,severity:e.severity,created_at:e.created_at}))}));
    return NextResponse.json({products});
  }
  return fail("Mục dữ liệu không hợp lệ.");
}

export async function POST(req:NextRequest) {
  const body=await req.json().catch(()=>({}));
  if(body.action==="request-approval") {
    const gate=await requireAdmin("approvals.request");
    if(gate.response)return gate.response;
    const action_type=String(body.action_type||"").slice(0,60);
    const summary=String(body.summary||"").trim().slice(0,300);
    const allowed=["product.update","product.disable","license.revoke","license.delete","device.ban","maintenance.toggle","other"];
    if(!allowed.includes(action_type)||!summary)return fail("Loại thao tác hoặc nội dung yêu cầu không hợp lệ.");
    const payload=body.payload&&typeof body.payload==="object"&&!Array.isArray(body.payload)?body.payload:{};
    const encoded=JSON.stringify(payload);
    if(encoded.length>5000)return fail("Thông tin yêu cầu quá dài.");
    const role=gate.admin!.role;
    const name=(gate.admin!.profile as any)?.display_name||(gate.admin!.profile as any)?.username||gate.admin!.user.email||"Owner";
    const {data,error}=await gate.admin!.db.from("admin_approval_requests").insert({
      action_type,summary,payload,requested_by:gate.admin!.user.id,requester_role:role,requester_name:String(name).slice(0,120),
      request_note:String((payload as any).description||"").slice(0,2000)
    }).select("id,status,created_at").single();
    if(error)return fail("Không thể gửi yêu cầu duyệt.",500);
    await gate.admin!.db.from("security_events").insert({event_type:"approval.requested",severity:"info",summary:"Đã gửi yêu cầu duyệt: "+summary,actor_id:gate.admin!.user.id,details:{request_id:data.id,action_type}});
    return NextResponse.json({request:data},{status:201});
  }

  const gate=await requireAdmin("approvals.review");
  if(gate.response)return gate.response;
  const db=gate.admin!.db;
  if(body.action==="configure-health") {
    const productId=String(body.product_id||"");
    const raw=String(body.health_check_url||"").trim();
    let normalized:string|null=null;
    if(raw) {
      try { normalized=(await safeHealthUrl(raw)).toString(); }
      catch(e) { return fail(e instanceof Error?e.message:"Health URL không hợp lệ."); }
    }
    const {error}=await db.from("products").update({health_check_url:normalized,health_status:"unknown",health_checked_at:null,health_http_status:null,health_last_error:null,updated_at:new Date().toISOString()}).eq("product_id",productId);
    if(error)return fail("Không lưu được Health URL.",500);
    return NextResponse.json({ok:true});
  }
  if(body.action==="run-health-check") {
    const productId=String(body.product_id||"");
    const {data:product,error:productError}=await db.from("products").select("product_id,name,health_check_url").eq("product_id",productId).maybeSingle();
    if(productError||!product)return fail("Không tìm thấy sản phẩm.",404);
    if(!product.health_check_url)return fail("Sản phẩm chưa được cấu hình Health URL.");
    let status:"healthy"|"unhealthy"="unhealthy",httpStatus:number|null=null,lastError:string|null=null;
    try {
      const url=await safeHealthUrl(product.health_check_url);
      const response=await fetch(url,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(6000),headers:{accept:"application/json,text/plain,*/*"}});
      httpStatus=response.status;
      if(response.ok)status="healthy";
      else lastError="Endpoint trả về HTTP "+response.status;
    } catch(e) {
      lastError=(e instanceof Error?e.message:"Không kết nối được API").slice(0,300);
    }
    const checkedAt=new Date().toISOString();
    await db.from("products").update({health_status:status,health_checked_at:checkedAt,health_http_status:httpStatus,health_last_error:lastError,updated_at:checkedAt}).eq("product_id",productId);
    await db.from("security_events").insert({event_type:"product_health_check",severity:status==="healthy"?"info":"warning",summary:status==="healthy"?"Health check thành công: "+product.name:"Health check thất bại: "+product.name+(lastError?" — "+lastError:""),actor_id:gate.admin!.user.id,details:{product_id:productId,http_status:httpStatus,error:lastError}});
    return NextResponse.json({status,http_status:httpStatus,error:lastError,checked_at:checkedAt});
  }
  return fail("Thao tác không được hỗ trợ.");
}

export async function PATCH(req:NextRequest) {
  const gate=await requireAdmin("approvals.review");
  if(gate.response)return gate.response;
  const body=await req.json().catch(()=>({}));
  if(body.action!=="review-approval"||typeof body.id!=="string"||!["approved","rejected"].includes(body.status))return fail("Dữ liệu duyệt không hợp lệ.");
  const reason=String(body.reason||"").trim().slice(0,1000);
  if(body.status==="rejected"&&!reason)return fail("Bắt buộc nhập lý do từ chối.");
  const db=gate.admin!.db;
  const {data,error}=await db.from("admin_approval_requests").update({
    status:body.status,reviewed_by:gate.admin!.user.id,reviewed_at:new Date().toISOString(),
    rejection_reason:body.status==="rejected"?reason:null,review_note:body.status==="approved"?(reason||null):null
  }).eq("id",body.id).eq("status","pending").select("id,status").maybeSingle();
  if(error)return fail("Không thể cập nhật yêu cầu duyệt.",500);
  if(!data)return fail("Yêu cầu đã được xử lý hoặc không tồn tại.",409);
  await db.from("security_events").insert({event_type:"approval.reviewed",severity:body.status==="rejected"?"warning":"info",summary:body.status==="approved"?"Server Owner đã duyệt yêu cầu":"Server Owner đã từ chối yêu cầu: "+reason,actor_id:gate.admin!.user.id,details:{request_id:body.id,status:body.status}});
  return NextResponse.json({request:data});
}
