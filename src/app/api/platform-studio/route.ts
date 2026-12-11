import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
type Db = NonNullable<Awaited<ReturnType<typeof requireAdmin>>["admin"]>["db"];
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown, max = 2000) => typeof v === "string" ? v.trim().slice(0, max) : "";
const allowed = (v: string, values: string[], fallback: string) => values.includes(v) ? v : fallback;
const TABLES: Record<string,string> = {
  schema:"manager_api_schemas", integration:"manager_integrations", faq:"manager_faq_entries",
  export:"manager_data_export_profiles", consumer:"manager_api_consumers"
};
async function owner() {
  const gate = await requireAdmin();
  if (gate.response) return { response:gate.response, db:null as Db|null, userId:"" };
  if (gate.admin!.role !== "owner") return { response:fail("Chỉ Server Owner được truy cập.",403), db:null as Db|null, userId:"" };
  return { response:null, db:gate.admin!.db, userId:gate.admin!.user.id };
}
export async function GET() {
  const gate=await owner(); if(gate.response)return gate.response;
  const db=gate.db!;
  const [schemas,integrations,faqs,exports,consumers,products]=await Promise.all([
    db.from("manager_api_schemas").select("*").order("updated_at",{ascending:false}).limit(250),
    db.from("manager_integrations").select("*").order("updated_at",{ascending:false}).limit(250),
    db.from("manager_faq_entries").select("*").order("sort_order").order("updated_at",{ascending:false}).limit(500),
    db.from("manager_data_export_profiles").select("*").order("updated_at",{ascending:false}).limit(250),
    db.from("manager_api_consumers").select("*").order("updated_at",{ascending:false}).limit(250),
    db.from("products").select("product_id,name").order("name").limit(500)
  ]);
  const errors=[schemas.error,integrations.error,faqs.error,exports.error,consumers.error,products.error].filter(Boolean);
  if(errors.length)return fail("Không tải được Platform Studio. Kiểm tra migration 032.",503);
  return NextResponse.json({schemas:schemas.data||[],integrations:integrations.data||[],faqs:faqs.data||[],exports:exports.data||[],consumers:consumers.data||[],products:products.data||[]});
}
export async function POST(request:NextRequest) {
  const gate=await owner(); if(gate.response)return gate.response;
  const body=await request.json().catch(()=>({})), db=gate.db!, userId=gate.userId;
  const action=str(body.action,30); let result:any;
  if(action==="schema") {
    const name=str(body.name,160),version=str(body.version,40),description=str(body.description,2000),raw=str(body.spec,200000);
    if(!name||!version)return fail("Nhập tên schema và phiên bản.");
    let spec:unknown={}; try{spec=JSON.parse(raw||"{}");}catch{return fail("Schema phải là JSON hợp lệ.");}
    if(!spec||typeof spec!=="object"||Array.isArray(spec))return fail("Schema phải là một đối tượng JSON.");
    result=await db.from(TABLES.schema).insert({name,version,description,spec,status:"draft",created_by:userId}).select("*").single();
  } else if(action==="integration") {
    const provider=str(body.provider,100),display_name=str(body.display_name,160);
    if(!provider||!display_name)return fail("Nhập nhà cung cấp và tên kết nối.");
    result=await db.from(TABLES.integration).insert({provider,display_name,category:allowed(str(body.category,60),["analytics","storage","email","payments","developer","other"],"other"),status:"planned",scopes:Array.isArray(body.scopes)?body.scopes.filter((x:unknown)=>typeof x==="string").slice(0,30).map((x:string)=>x.slice(0,80)):[],metadata:{},notes:str(body.notes,2000),created_by:userId}).select("*").single();
  } else if(action==="faq") {
    const question=str(body.question,500),answer=str(body.answer,10000);
    if(!question||!answer)return fail("Nhập câu hỏi và câu trả lời.");
    result=await db.from(TABLES.faq).insert({question,answer,category:str(body.category,100)||"general",locale:allowed(str(body.locale,20),["vi-VN","en-US"],"vi-VN"),created_by:userId}).select("*").single();
  } else if(action==="export") {
    const name=str(body.name,160),source_table=str(body.source_table,80);
    const safe=["products","manager_customers","manager_billing_records","manager_incidents","manager_experiments","manager_content_pages","manager_pricing_plans","manager_product_dependencies","manager_api_schemas","manager_integrations","manager_faq_entries","manager_api_consumers"];
    if(!name||!safe.includes(source_table))return fail("Tên và bảng nguồn không hợp lệ.");
    result=await db.from(TABLES.export).insert({name,source_table,format:allowed(str(body.format,10),["json","csv"],"json"),columns:Array.isArray(body.columns)?body.columns.filter((x:unknown)=>typeof x==="string").slice(0,50):[],filters:{},created_by:userId}).select("*").single();
  } else if(action==="consumer") {
    const name=str(body.name,160); if(!name)return fail("Nhập tên ứng dụng sử dụng API.");
    result=await db.from(TABLES.consumer).insert({name,contact:str(body.contact,200),description:str(body.description,1000),product_id:str(body.product_id,120)||null,notes:str(body.notes,2000),created_by:userId}).select("*").single();
  } else return fail("Thao tác không hợp lệ.");
  if(result.error)return fail(result.error.code==="23505"?"Bản ghi đã tồn tại.":"Không thể lưu: "+result.error.message);
  return NextResponse.json({ok:true,row:result.data},{status:201});
}
export async function PATCH(request:NextRequest) {
  const gate=await owner(); if(gate.response)return gate.response;
  const body=await request.json().catch(()=>({})), resource=str(body.resource,30), id=str(body.id,80);
  if(!id||!TABLES[resource])return fail("Yêu cầu cập nhật không hợp lệ.");
  const now=new Date().toISOString(); let patch:Record<string,unknown>={updated_at:now};
  if(resource==="schema")patch.status=allowed(str(body.status,20),["draft","active","archived"],"draft");
  else if(resource==="integration")patch.status=allowed(str(body.status,20),["planned","connected","disabled"],"planned");
  else if(resource==="faq")patch.status=allowed(str(body.status,20),["draft","published","archived"],"draft");
  else if(resource==="export")patch.format=allowed(str(body.format,10),["json","csv"],"json");
  else if(resource==="consumer")patch.status=allowed(str(body.status,20),["active","inactive","archived"],"active");
  const {data,error}=await gate.db!.from(TABLES[resource]).update(patch).eq("id",id).select("*").single();
  if(error)return fail("Không cập nhật được: "+error.message);
  return NextResponse.json({ok:true,row:data});
}
export async function DELETE(request:NextRequest) {
  const gate=await owner(); if(gate.response)return gate.response;
  const resource=str(request.nextUrl.searchParams.get("resource"),30),id=str(request.nextUrl.searchParams.get("id"),80);
  if(!id||!TABLES[resource])return fail("Yêu cầu xóa không hợp lệ.");
  const {error}=await gate.db!.from(TABLES[resource]).delete().eq("id",id);
  if(error)return fail("Không thể xóa bản ghi.");
  return NextResponse.json({ok:true});
}
