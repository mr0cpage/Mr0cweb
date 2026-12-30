import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
const jsonHeaders = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: jsonHeaders }); }

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(token || "")) return NextResponse.json({ valid:false, message:"API Link không hợp lệ hoặc đã bị thu hồi.", code:"invalid_api_link" }, { status:401, headers:jsonHeaders });
    const limit = checkRateLimit("product-link:"+getClientIp(request), 60, 60_000);
    if (!limit.allowed) return NextResponse.json({ valid:false,message:"Quá nhiều yêu cầu.",code:"rate_limited" }, { status:429,headers:{...jsonHeaders,"Retry-After":String(limit.retryAfterSeconds)} });
    const body = await request.json().catch(()=>({}));
    const key = typeof body.key==="string" ? body.key.trim().toUpperCase() : "";
    const deviceId = typeof body.device_id==="string" ? body.device_id.trim() : "";
    const deviceName = typeof body.device_name==="string" ? body.device_name.trim().slice(0,80)||null : null;
    if (!key || key.length>100 || !deviceId || deviceId.length>128) return NextResponse.json({valid:false,message:"Thiếu hoặc sai key / device_id.",code:"missing_params"},{status:400,headers:jsonHeaders});
    const db=createServiceClient();
    const tokenHash=createHash("sha256").update(token).digest("hex");
    const {data:link,error:linkError}=await db.from("manager_product_api_links").select("id,product_id,status").eq("token_hash",tokenHash).maybeSingle();
    if(linkError) throw linkError;
    if(!link || link.status!=="active") return NextResponse.json({valid:false,message:"API Link không hợp lệ hoặc đã bị thu hồi.",code:"invalid_api_link"},{status:401,headers:jsonHeaders});
    const {data:product,error:productError}=await db.from("products").select("product_id,is_active").eq("product_id",link.product_id).maybeSingle();
    if(productError) throw productError;
    if(!product || !product.is_active) return NextResponse.json({valid:false,message:"Sản phẩm không tồn tại hoặc đã bị tắt.",code:"product_disabled"},{status:403,headers:jsonHeaders});
    const {data:ban,error:banError}=await db.from("global_device_bans").select("device_id").eq("device_id",deviceId).maybeSingle();
    if(banError) throw banError;
    if(ban) return NextResponse.json({valid:false,message:"Thiết bị không được phép sử dụng.",code:"device_banned"},{status:403,headers:jsonHeaders});
    const {getMaintenanceStatus}=await import("@/lib/maintenance");
    const maintenance=await getMaintenanceStatus(link.product_id);
    if(maintenance.active) return NextResponse.json({valid:false,message:maintenance.message,code:"maintenance"},{status:503,headers:jsonHeaders});
    const {data,error}=await db.rpc("validate_license_device",{p_key:key,p_product_id:link.product_id,p_device_id:deviceId,p_device_name:deviceName});
    if(error) throw error;
    if(!data || typeof data.valid!=="boolean") throw new Error("Invalid license validation response");
    await db.from("manager_product_api_links").update({last_used_at:new Date().toISOString()}).eq("id",link.id).eq("status","active");
    return NextResponse.json(data,{status:data.valid?200:403,headers:jsonHeaders});
  } catch(error) {
    console.error("Product API Link validation error:",error);
    return NextResponse.json({valid:false,message:"Lỗi máy chủ khi xác thực.",code:"server_error"},{status:500,headers:jsonHeaders});
  }
}
