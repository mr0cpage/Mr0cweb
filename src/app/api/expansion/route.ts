import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
type Db = NonNullable<Awaited<ReturnType<typeof requireAdmin>>["admin"]>["db"];
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown, max = 2000) => typeof v === "string" ? v.trim().slice(0, max) : "";
const allowed = (v: string, values: string[], fallback: string) => values.includes(v) ? v : fallback;

async function owner() {
  const gate = await requireAdmin();
  if (gate.response) return { response: gate.response, db: null as Db | null, userId: "" };
  if (gate.admin!.role !== "owner") return { response: fail("Chức năng này chỉ dành cho Server Owner.", 403), db: null as Db | null, userId: "" };
  return { response: null, db: gate.admin!.db, userId: gate.admin!.user.id };
}

export async function GET() {
  const gate = await owner();
  if (gate.response) return gate.response;
  const db = gate.db!;
  const [customers, billing, incidents, experiments, pages, plans, dependencies, products, incidentEvents] = await Promise.all([
    db.from("manager_customers").select("*").order("created_at", { ascending: false }).limit(250),
    db.from("manager_billing_records").select("*").order("created_at", { ascending: false }).limit(250),
    db.from("manager_incidents").select("*").order("created_at", { ascending: false }).limit(150),
    db.from("manager_experiments").select("*").order("created_at", { ascending: false }).limit(150),
    db.from("manager_content_pages").select("*").order("updated_at", { ascending: false }).limit(200),
    db.from("manager_pricing_plans").select("*").order("created_at", { ascending: false }).limit(200),
    db.from("manager_product_dependencies").select("*").order("created_at", { ascending: false }).limit(200),
    db.from("products").select("product_id,name").order("name", { ascending: true }).limit(500),
    db.from("manager_incident_events").select("*").order("created_at", { ascending: false }).limit(500)
  ]);
  const errors = [customers.error,billing.error,incidents.error,experiments.error,pages.error,plans.error,dependencies.error,products.error,incidentEvents.error].filter(Boolean);
  if (errors.length) return fail("Không tải được dữ liệu Expansion Center. Kiểm tra migration 031 đã được áp dụng.", 503);
  return NextResponse.json({
    customers: customers.data || [], billing: billing.data || [], incidents: incidents.data || [],
    experiments: experiments.data || [], pages: pages.data || [], plans: plans.data || [], dependencies: dependencies.data || [], products: products.data || [], incident_events: incidentEvents.data || [],
    generated_at: new Date().toISOString()
  });
}

export async function POST(request: NextRequest) {
  const gate = await owner();
  if (gate.response) return gate.response;
  const db = gate.db!, userId = gate.userId;
  const body = await request.json().catch(() => ({}));
  const action = str(body.action, 50);
  let result: any;

  if (action === "customer") {
    const display_name = str(body.display_name,160), email = str(body.email,254).toLowerCase() || null;
    if (!display_name) return fail("Nhập tên khách hàng.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Email không hợp lệ.");
    result = await db.from("manager_customers").insert({
      display_name,email,external_ref:str(body.external_ref,120)||null,
      tags:Array.isArray(body.tags)?body.tags.filter((x:unknown)=>typeof x==="string").slice(0,20).map((x:string)=>x.slice(0,40)):[],
      contact_preferences:body.contact_preferences && typeof body.contact_preferences==="object"&&!Array.isArray(body.contact_preferences)?body.contact_preferences:{email_updates:false,product_updates:false},
      notes:str(body.notes,2000),created_by:userId
    }).select("*").single();
  } else if (action === "billing") {
    const reference = str(body.reference,80), amount = Number(body.amount);
    if (!reference || !Number.isFinite(amount) || amount < 0 || amount > 1000000000000) return fail("Nhập mã tham chiếu và số tiền hợp lệ.");
    const currency = str(body.currency,3).toUpperCase() || "USD";
    if (!/^[A-Z]{3}$/.test(currency)) return fail("Mã tiền tệ phải gồm 3 chữ cái.");
    result = await db.from("manager_billing_records").insert({
      reference,amount,currency,description:str(body.description,1000),
      customer_id:str(body.customer_id,80)||null,status:"draft",created_by:userId
    }).select("*").single();
  } else if (action === "incident") {
    const title = str(body.title,200);
    if (!title) return fail("Nhập tiêu đề sự cố.");
    result = await db.from("manager_incidents").insert({
      title,description:str(body.description,4000),severity:allowed(str(body.severity,20),["low","medium","high","critical"],"medium"),
      affected_product_ids:Array.isArray(body.affected_product_ids)?body.affected_product_ids.filter((x:unknown)=>typeof x==="string").slice(0,30):[],
      created_by:userId
    }).select("*").single();
    if (!result.error) await db.from("manager_incident_events").insert({incident_id:result.data.id,event_type:"created",message:"Sự cố được tạo.",created_by:userId});
  } else if (action === "plan") {
    const product_id=str(body.product_id,120), plan_name=str(body.plan_name,120), amount=Number(body.amount);
    if(!product_id||!plan_name||!Number.isFinite(amount)||amount<0) return fail("Chọn sản phẩm, tên gói và số tiền hợp lệ.");
    const currency=str(body.currency,3).toUpperCase()||"VND";
    if(!/^[A-Z]{3}$/.test(currency)) return fail("Mã tiền tệ phải gồm 3 chữ cái.");
    result=await db.from("manager_pricing_plans").insert({product_id,plan_name,description:str(body.description,1000),amount,currency,billing_interval:allowed(str(body.billing_interval,20),["one_time","monthly","yearly"],"one_time"),created_by:userId}).select("*").single();
  } else if (action === "dependency") {
    const product_id=str(body.product_id,120), depends_on_product_id=str(body.depends_on_product_id,120);
    if(!product_id||!depends_on_product_id||product_id===depends_on_product_id) return fail("Chọn hai sản phẩm khác nhau.");
    result=await db.from("manager_product_dependencies").insert({product_id,depends_on_product_id,dependency_type:allowed(str(body.dependency_type,20),["required","optional"],"required"),notes:str(body.notes,1000),created_by:userId}).select("*").single();
  } else if (action === "experiment") {
    const name = str(body.name,160);
    if (!name) return fail("Nhập tên thử nghiệm.");
    result = await db.from("manager_experiments").insert({
      name,hypothesis:str(body.hypothesis,2000),created_by:userId,
      variants:[{name:"A"},{name:"B"}]
    }).select("*").single();
  } else if (action === "page") {
    const slug = str(body.slug,100).toLowerCase(), title = str(body.title,180), content = str(body.body,20000);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return fail("Slug chỉ gồm chữ thường, số và dấu gạch nối.");
    if (!title) return fail("Nhập tiêu đề trang.");
    result = await db.from("manager_content_pages").insert({
      slug,title,body:content,created_by:userId
    }).select("*").single();
  } else return fail("Thao tác không hợp lệ.");

  if (result.error) return fail(result.error.code==="23505"?"Dữ liệu đã tồn tại.": "Không thể lưu dữ liệu: "+result.error.message, 400);
  return NextResponse.json({ ok:true, row:result.data }, { status:201 });
}

export async function PATCH(request: NextRequest) {
  const gate = await owner();
  if (gate.response) return gate.response;
  const db = gate.db!, userId = gate.userId;
  const body = await request.json().catch(() => ({}));
  const rawResource = str(body.resource,30), id = str(body.id,80), action = str(body.action,40);
  const resource = rawResource === "dependencies" ? "dependency" : rawResource.endsWith("s") && rawResource !== "status" ? rawResource.slice(0,-1) : rawResource;
  if (!id) return fail("Thiếu ID.");
  const now = new Date().toISOString();
  let result: any;
  if (resource==="customer") {
    const patch:Record<string,unknown>={updated_at:now};
    for(const k of ["display_name","email","external_ref","notes","tags","status"]) if(body[k]!==undefined) patch[k]=body[k];
    result=await db.from("manager_customers").update(patch).eq("id",id).select("*").single();
  } else if (resource==="billing") {
    const status=allowed(str(body.status,20),["draft","pending","paid","refunded","void"],"draft");
    result=await db.from("manager_billing_records").update({status,paid_at:status==="paid"?now:null,updated_at:now}).eq("id",id).select("*").single();
  } else if (resource==="incident") {
    const status=allowed(str(body.status,20),["open","investigating","monitoring","resolved"],"open");
    result=await db.from("manager_incidents").update({status,resolved_at:status==="resolved"?now:null,updated_at:now}).eq("id",id).select("*").single();
    if(!result.error) await db.from("manager_incident_events").insert({incident_id:id,event_type:"status_changed",message:"Trạng thái chuyển thành "+status+".",created_by:userId});
  } else if (resource==="experiment") {
    const status=allowed(str(body.status,20),["draft","running","paused","completed"],"draft");
    result=await db.from("manager_experiments").update({status,updated_at:now}).eq("id",id).select("*").single();
  } else if (resource==="plan") {
    result=await db.from("manager_pricing_plans").update({is_active:body.is_active===true,updated_at:now}).eq("id",id).select("*").single();
  } else if (resource==="dependency") {
    result=await db.from("manager_product_dependencies").update({is_active:body.is_active===true}).eq("id",id).select("*").single();
  } else if (resource==="page") {
    const status=allowed(str(body.status,20),["draft","published","archived"],"draft");
    result=await db.from("manager_content_pages").update({status,published_at:status==="published"?now:null,updated_at:now}).eq("id",id).select("*").single();
  } else return fail("Loại dữ liệu không hợp lệ.");
  if(result.error) return fail("Không cập nhật được dữ liệu: "+result.error.message,400);
  return NextResponse.json({ok:true,row:result.data});
}

export async function DELETE(request: NextRequest) {
  const gate = await owner();
  if (gate.response) return gate.response;
  const rawResource = str(request.nextUrl.searchParams.get("resource"),30);
  const resource = rawResource === "dependencies" ? "dependency" : rawResource.endsWith("s") && rawResource !== "status" ? rawResource.slice(0,-1) : rawResource;
  const id = str(request.nextUrl.searchParams.get("id"),80);
  const tables:Record<string,string>={customer:"manager_customers",billing:"manager_billing_records",incident:"manager_incidents",experiment:"manager_experiments",page:"manager_content_pages",plan:"manager_pricing_plans",dependency:"manager_product_dependencies"};
  if(!id||!tables[resource]) return fail("Yêu cầu xóa không hợp lệ.");
  const {error}=await gate.db!.from(tables[resource]).delete().eq("id",id);
  if(error) return fail("Không thể xóa dữ liệu.",400);
  return NextResponse.json({ok:true});
}
