import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
const ALLOWED_PERMISSIONS = ["chat.use","chat.moderate","support.manage","support.chat","support.delete","keys.view","keys.manage","devices.view","devices.manage","products.view","products.manage","getkey.view","getkey.manage","shortlinks.view","shortlinks.manage","news.manage","customers.view","reports.view"] as const;
const LOGIN_DOMAIN = "accounts.mroc.internal";
const loginEmail = (username: string) => username.toLowerCase() + "@" + LOGIN_DOMAIN;
const safeText = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0,max) : "";

function allowedForActor(gate: Awaited<ReturnType<typeof requireAdmin>>) {
  if (gate.admin?.role === "owner") return [...ALLOWED_PERMISSIONS];
  const source = gate.admin?.role === "manager_owner" ? gate.admin.profile?.delegated_permissions : gate.admin?.permissions;
  const granted = new Set(Array.isArray(source) ? source.filter((x: unknown): x is string => typeof x === "string") : []);
  return ALLOWED_PERMISSIONS.filter((p) => granted.has(p) || (p.endsWith(".view") && granted.has(p.replace(".view", ".manage"))));
}

export async function GET() {
  const gate = await requireAdmin("modders.manage");
  if (gate.response) return gate.response;
  let query = gate.admin!.db.from("manager_subaccounts")
    .select("user_id,username,admin_tag,display_name,avatar_url,permissions,assigned_product_ids,owner_id,active,created_at,updated_at")
    .order("created_at",{ascending:false});
  if (gate.admin!.role === "manager_owner") query = query.eq("owner_id", gate.admin!.user.id);
  const { data, error } = await query;
  if (error) return NextResponse.json({error:error.message},{status:500});
  return NextResponse.json({accounts:data ?? [], availablePermissions:allowedForActor(gate)});
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin("modders.manage");
  if (gate.response) return gate.response;
  const body = await request.json().catch(()=>({}));
  const action = safeText(body.action,40);
  if (action === "create") {
    const username = safeText(body.username,32).toLowerCase();
    const display_name = safeText(body.display_name,60);
    const admin_tag = safeText(body.admin_tag,24);
    const password = typeof body.password === "string" ? body.password : "";
    const avatar_url = safeText(body.avatar_url,500) || null;
    const allowed = new Set<string>(allowedForActor(gate));
    const requested = Array.isArray(body.permissions) ? body.permissions.filter((p: unknown): p is string => typeof p === "string" && allowed.has(p)) : ["keys.view","devices.view","products.view"];
    const permissions = Array.from(new Set(["chat.use", ...requested]));
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return NextResponse.json({error:"Tên đăng nhập phải có 3–32 ký tự: chữ, số, dấu chấm, gạch dưới hoặc gạch ngang."},{status:400});
    if (!display_name) return NextResponse.json({error:"Nhập tên hiển thị."},{status:400});
    if (avatar_url && !/^https:\/\//i.test(avatar_url)) return NextResponse.json({error:"Avatar phải là URL HTTPS."},{status:400});
    if (!/^[A-Za-z0-9_-]{2,24}$/.test(admin_tag) || ["OWNER","EVERYONE"].includes(admin_tag.toUpperCase())) return NextResponse.json({error:"ID quản trị không hợp lệ hoặc đã được dành riêng."},{status:400});
    if (password.length < 10) return NextResponse.json({error:"Mật khẩu phải có ít nhất 10 ký tự."},{status:400});
    const assignedProductIds = Array.isArray(body.assigned_product_ids)
      ? Array.from(new Set(body.assigned_product_ids.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0).map((x: string) => x.trim().toLowerCase()))).slice(0, 100)
      : [];
    if (assignedProductIds.length) {
      const { data: products, error: productError } = await gate.admin!.db.from("products").select("product_id").in("product_id", assignedProductIds);
      if (productError || products?.length !== assignedProductIds.length) return NextResponse.json({error:"Có sản phẩm không tồn tại."},{status:400});
    }
    const email = loginEmail(username);
    const created = await gate.admin!.db.auth.admin.createUser({
      email, password, email_confirm:true,
      app_metadata:{role:"admin_sub"},
      user_metadata:{display_name}
    });
    if (created.error || !created.data.user) return NextResponse.json({error:created.error?.message || "Không tạo được tài khoản."},{status:400});
    const ownerId = gate.admin!.role === "manager_owner" ? gate.admin!.user.id : (safeText(body.owner_id,80) || null);
    if (ownerId) { const { data: owner } = await gate.admin!.db.from("manager_owner_accounts").select("user_id").eq("user_id",ownerId).eq("active",true).maybeSingle(); if (!owner) { await gate.admin!.db.auth.admin.deleteUser(created.data.user.id); return NextResponse.json({error:"Owner được gán không tồn tại hoặc đã bị khóa."},{status:400}); } }
    const {error} = await gate.admin!.db.from("manager_subaccounts").insert({
      user_id:created.data.user.id, username, admin_tag, display_name, avatar_url, permissions,
      assigned_product_ids: assignedProductIds,
      owner_id: ownerId,
      created_by:gate.admin!.user.id
    });
    if (error) {
      await gate.admin!.db.auth.admin.deleteUser(created.data.user.id);
      return NextResponse.json({error:error.message},{status:400});
    }
    await gate.admin!.db.from("admin_activity_logs").insert({action:"create",entity_type:"modder",entity_id:created.data.user.id,summary:"Tạo Modder: "+display_name,actor_id:gate.admin!.user.id});
    return NextResponse.json({ok:true,account:{user_id:created.data.user.id,username,admin_tag,display_name,avatar_url,permissions,owner_id:ownerId,active:true}},{status:201});
  }
  return NextResponse.json({error:"Action không hợp lệ."},{status:400});
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin("modders.manage");
  if (gate.response) return gate.response;
  const body = await request.json().catch(()=>({}));
  const user_id = safeText(body.user_id,80);
  if (!user_id || user_id === gate.admin!.user.id) return NextResponse.json({error:"Tài khoản không hợp lệ."},{status:400});
  const db = gate.admin!.db;
  let lookup = db.from("manager_subaccounts").select("*").eq("user_id",user_id);
  if (gate.admin!.role === "manager_owner") lookup = lookup.eq("owner_id", gate.admin!.user.id);
  const {data:current,error:readError} = await lookup.maybeSingle();
  if (readError || !current) return NextResponse.json({error:"Không tìm thấy Modder trong phạm vi quản lý của bạn."},{status:404});
  const updates: Record<string,unknown> = {updated_at:new Date().toISOString()};
  if (body.username !== undefined) {
    const username = safeText(body.username,32).toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return NextResponse.json({error:"Tên đăng nhập không hợp lệ."},{status:400});
    updates.username = username;
  }
  if (body.admin_tag !== undefined) {
    const tag = safeText(body.admin_tag,24);
    if (!/^[A-Za-z0-9_-]{2,24}$/.test(tag) || ["OWNER","EVERYONE"].includes(tag.toUpperCase())) return NextResponse.json({error:"ID quản trị không hợp lệ."},{status:400});
    updates.admin_tag = tag;
  }
  if (body.display_name !== undefined) {
    const name = safeText(body.display_name,60);
    if (!name) return NextResponse.json({error:"Tên hiển thị không được trống."},{status:400});
    updates.display_name = name;
  }
  if (body.avatar_url !== undefined) {
    const avatar = safeText(body.avatar_url,500);
    if (avatar && !/^https:\/\//i.test(avatar)) return NextResponse.json({error:"Avatar phải là URL HTTPS."},{status:400});
    updates.avatar_url = avatar || null;
  }
  if (body.permissions !== undefined) {
    if (!Array.isArray(body.permissions)) return NextResponse.json({error:"Danh sách quyền không hợp lệ."},{status:400});
    const allowed = new Set<string>(allowedForActor(gate));
    updates.permissions = Array.from(new Set(["chat.use", ...body.permissions.filter((p: unknown): p is string => typeof p === "string" && allowed.has(p))]));
  }
  if (body.assigned_product_ids !== undefined) {
    if (!Array.isArray(body.assigned_product_ids) || body.assigned_product_ids.length > 100 || body.assigned_product_ids.some((x:unknown)=>typeof x!=="string")) return NextResponse.json({error:"Danh sách sản phẩm không hợp lệ."},{status:400});
    const ids=Array.from(new Set(body.assigned_product_ids as string[]));
    if(ids.length){const {data:products,error:productError}=await db.from("products").select("product_id").in("product_id",ids);if(productError||products?.length!==ids.length)return NextResponse.json({error:"Có sản phẩm không tồn tại."},{status:400});}
    updates.assigned_product_ids=ids;
  }
  if (body.active !== undefined) updates.active = body.active === true;
  if (body.owner_id !== undefined) {
    if (gate.admin!.role !== "owner") return NextResponse.json({error:"Chỉ Chủ server được chuyển Modder giữa các Owner."},{status:403});
    const nextOwner = safeText(body.owner_id,80) || null;
    if (nextOwner) { const {data:owner}=await db.from("manager_owner_accounts").select("user_id").eq("user_id",nextOwner).eq("active",true).maybeSingle(); if(!owner)return NextResponse.json({error:"Owner được gán không tồn tại hoặc đã bị khóa."},{status:400}); }
    updates.owner_id = nextOwner;
  }
  if (typeof body.password === "string" && body.password.length) {
    if (body.password.length < 10) return NextResponse.json({error:"Mật khẩu mới phải có ít nhất 10 ký tự."},{status:400});
    const authUpdate = await db.auth.admin.updateUserById(user_id,{password:body.password});
    if (authUpdate.error) return NextResponse.json({error:authUpdate.error.message},{status:400});
  }
  let updateQuery = db.from("manager_subaccounts").update(updates).eq("user_id",user_id);
  if (gate.admin!.role === "manager_owner") updateQuery = updateQuery.eq("owner_id", gate.admin!.user.id);
  const {data,error} = await updateQuery
    .select("user_id,username,admin_tag,display_name,avatar_url,permissions,assigned_product_ids,owner_id,active,created_at,updated_at").single();
  if (error) return NextResponse.json({error:error.message},{status:400});
  if (typeof body.username === "string" && data.username !== current.username) {
    const authUpdate = await db.auth.admin.updateUserById(user_id,{email:loginEmail(data.username)});
    if (authUpdate.error) {
      await db.from("manager_subaccounts").update({username:current.username}).eq("user_id",user_id);
      return NextResponse.json({error:authUpdate.error.message},{status:400});
    }
  }
  await db.auth.admin.updateUserById(user_id,{user_metadata:{display_name:data.display_name}});
  await db.from("admin_activity_logs").insert({action:"update",entity_type:"modder",entity_id:user_id,summary:"Cập nhật Modder: "+data.display_name,actor_id:gate.admin!.user.id});
  return NextResponse.json({ok:true,account:data});
}

export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin("modders.manage");
  if (gate.response) return gate.response;
  const user_id = safeText(request.nextUrl.searchParams.get("user_id"),80);
  if (!user_id || user_id === gate.admin!.user.id) return NextResponse.json({error:"Tài khoản không hợp lệ."},{status:400});
  const db = gate.admin!.db;
  let lookup = db.from("manager_subaccounts").select("user_id,display_name").eq("user_id",user_id);
  if (gate.admin!.role === "manager_owner") lookup = lookup.eq("owner_id", gate.admin!.user.id);
  const {data:current,error} = await lookup.maybeSingle();
  if (error || !current) return NextResponse.json({error:"Không tìm thấy Modder trong phạm vi quản lý của bạn."},{status:404});
  const {error:deleteError} = await db.auth.admin.deleteUser(user_id);
  if (deleteError) return NextResponse.json({error:deleteError.message},{status:500});
  await db.from("admin_activity_logs").insert({action:"delete",entity_type:"modder",entity_id:user_id,summary:"Xóa Modder: "+current.display_name,actor_id:gate.admin!.user.id});
  return NextResponse.json({ok:true,message:"Đã xóa tài khoản Modder."});
}
