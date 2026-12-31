import {NextResponse} from "next/server";
import {createServiceClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function GET(){
 const db=createServiceClient();
 const [maintenance,products]=await Promise.all([
  db.from("system_maintenance").select("enabled,manual_enabled,message,scope,product_ids,starts_at,ends_at").eq("id",1).maybeSingle(),
  db.from("products").select("product_id,name,is_active").order("name")
 ]);
 if(maintenance.error||products.error)return NextResponse.json({error:"Không tải được trạng thái dịch vụ."},{status:500});
 const m=maintenance.data,now=Date.now();
 const start=m?.starts_at?new Date(m.starts_at).getTime():null;
 const end=m?.ends_at?new Date(m.ends_at).getTime():null;
 const scheduled=start!==null&&Number.isFinite(start)&&now>=start&&(end===null||!Number.isFinite(end)||now<end);
 const legacyManual=m?.manual_enabled==null&&!!m?.enabled&&start===null&&(end===null||now<end);
 const active=m?.manual_enabled===true||legacyManual||scheduled;
 return NextResponse.json({overall:active?"maintenance":"operational",message:active?m?.message:null,services:(products.data||[]).map(p=>({id:p.product_id,name:p.name,status:!p.is_active?"offline":active&&(m?.scope==="all"||m?.product_ids?.includes(p.product_id))?"maintenance":"operational"})),updated_at:new Date().toISOString()},{headers:{"Cache-Control":"public, s-maxage=30, stale-while-revalidate=60"}});
}
