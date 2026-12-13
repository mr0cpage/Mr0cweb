import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
const ALLOWED_OWNER_PERMISSIONS = ["chat.use","chat.moderate","support.manage","support.chat","support.delete","news.manage","keys.view","keys.manage","products.view","products.manage","devices.view","devices.manage","getkey.view","getkey.manage","shortlinks.view","shortlinks.manage","customers.view","reports.view"] as const;
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const emailFor = (username: string) => username + "@accounts.mroc.internal";

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db.from("manager_owner_accounts")
    .select("user_id,username,display_name,auth_email,delegated_permissions,active,created_at,updated_at")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ owners: data || [], availablePermissions: ALLOWED_OWNER_PERMISSIONS });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const username = text(body.username, 32).toLowerCase();
  const displayName = text(body.display_name, 60);
  const authEmail = text(body.auth_email, 254).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return NextResponse.json({ error: "Username Owner phải dài 3–32 ký tự, gồm chữ thường, số, dấu chấm, _ hoặc -." }, { status: 400 });
  if (!displayName) return NextResponse.json({ error: "Nhập tên hiển thị Owner." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail)) return NextResponse.json({ error: "Nhập Gmail hợp lệ cho Owner." }, { status: 400 });
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8 || password.length > 128) return NextResponse.json({ error: "Mật khẩu Owner phải dài từ 8 đến 128 ký tự." }, { status: 400 });

  const delegatedPermissions = Array.from(new Set(Array.isArray(body.delegated_permissions) ? body.delegated_permissions.filter((p: unknown): p is string => typeof p === "string" && (ALLOWED_OWNER_PERMISSIONS as readonly string[]).includes(p)) : ["chat.use","products.view"]));
  const db = gate.admin!.db;
  const created = await db.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
    app_metadata: { role: "admin_owner" },
    user_metadata: { display_name: displayName }
  });
  if (created.error || !created.data.user) return NextResponse.json({ error: created.error?.message || "Không tạo được tài khoản Owner." }, { status: 400 });

  const { error } = await db.from("manager_owner_accounts").insert({
    user_id: created.data.user.id, username, display_name: displayName, admin_tag: "OWN_" + username.toUpperCase().slice(0, 18),
    auth_email: authEmail, ssh_public_key: null, ssh_fingerprint: null, permissions: Array.from(new Set(["chat.use","modders.manage", ...ALLOWED_OWNER_PERMISSIONS])), delegated_permissions: delegatedPermissions,
    created_by: gate.admin!.user.id
  });
  if (error) {
    await db.auth.admin.deleteUser(created.data.user.id);
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  await db.from("admin_activity_logs").insert({ action: "create", entity_type: "owner", entity_id: created.data.user.id, summary: "Tạo Owner: " + displayName, actor_id: gate.admin!.user.id });
  return NextResponse.json({ ok: true, owner: { user_id: created.data.user.id, username, display_name: displayName, auth_email: authEmail, delegated_permissions: delegatedPermissions, active: true } }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const userId = text(body.user_id, 80);
  if (!userId || userId === gate.admin!.user.id) return NextResponse.json({ error: "Owner không hợp lệ." }, { status: 400 });
  const db = gate.admin!.db;
  const { data: current } = await db.from("manager_owner_accounts").select("user_id,username,auth_email").eq("user_id", userId).maybeSingle();
  if (!current) return NextResponse.json({ error: "Không tìm thấy Owner." }, { status: 404 });
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.password !== undefined) {
    if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128) return NextResponse.json({ error: "Mật khẩu Owner phải dài từ 8 đến 128 ký tự." }, { status: 400 });
    const { error: passwordError } = await db.auth.admin.updateUserById(userId, { password: body.password });
    if (passwordError) return NextResponse.json({ error: passwordError.message || "Không cập nhật được mật khẩu Owner." }, { status: 400 });
  }
  if (body.display_name !== undefined) {
    const value = text(body.display_name, 60);
    if (!value) return NextResponse.json({ error: "Tên hiển thị không được trống." }, { status: 400 });
    updates.display_name = value;
    await db.auth.admin.updateUserById(userId, { user_metadata: { display_name: value } });
  }
  if (body.auth_email !== undefined) {
    const value = text(body.auth_email, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return NextResponse.json({ error: "Gmail không hợp lệ." }, { status: 400 });
    updates.auth_email = value;
    const { error: authEmailError } = await db.auth.admin.updateUserById(userId, { email: value, email_confirm: true });
    if (authEmailError) return NextResponse.json({ error: authEmailError.message || "Không cập nhật được Gmail đăng nhập." }, { status: 400 });
  }
  if (body.delegated_permissions !== undefined) {
    if (!Array.isArray(body.delegated_permissions)) return NextResponse.json({ error: "Danh sách quyền giao cho Modder không hợp lệ." }, { status: 400 });
    updates.delegated_permissions = Array.from(new Set(body.delegated_permissions.filter((p: unknown): p is string => typeof p === "string" && (ALLOWED_OWNER_PERMISSIONS as readonly string[]).includes(p))));
  }
  if (body.active !== undefined) updates.active = body.active === true;
  const emailChanged = body.auth_email !== undefined;
  const disabled = body.active === false;
  if (emailChanged || disabled) {
    const revokedAt = new Date().toISOString();
    await db.from("manager_ssh_sessions").update({ revoked_at: revokedAt })
      .eq("user_id", userId).eq("role", "owner").is("revoked_at", null);
    await db.from("manager_auth_devices").update({ revoked_at: revokedAt }).eq("user_id", userId).is("revoked_at", null);
    await db.from("manager_ssh_login_grants").update({ used_at: revokedAt })
      .eq("user_id", userId).eq("role", "owner").is("used_at", null);
  }
  const { data, error } = await db.from("manager_owner_accounts").update(updates).eq("user_id", userId)
    .select("user_id,username,display_name,auth_email,delegated_permissions,active,created_at,updated_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await db.from("admin_activity_logs").insert({ action: "update", entity_type: "owner", entity_id: userId, summary: "Cập nhật Owner: " + data.display_name, actor_id: gate.admin!.user.id });
  return NextResponse.json({ ok: true, owner: data });
}

export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const userId = text(request.nextUrl.searchParams.get("user_id"), 80);
  if (!userId || userId === gate.admin!.user.id) return NextResponse.json({ error: "Owner không hợp lệ." }, { status: 400 });
  const db = gate.admin!.db;
  const { data: owner } = await db.from("manager_owner_accounts").select("user_id,display_name").eq("user_id", userId).maybeSingle();
  if (!owner) return NextResponse.json({ error: "Không tìm thấy Owner." }, { status: 404 });
  const { error } = await db.auth.admin.deleteUser(userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db.from("admin_activity_logs").insert({ action: "delete", entity_type: "owner", entity_id: userId, summary: "Xóa Owner: " + owner.display_name, actor_id: gate.admin!.user.id });
  return NextResponse.json({ ok: true });
}
