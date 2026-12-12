import { createAuthClient, createServiceClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function requireAdmin(permission?: string) {
  const auth = await createAuthClient();
  const [{ data: { user }, error }, { data: { session } }] = await Promise.all([
    auth.auth.getUser(), auth.auth.getSession()
  ]);

  if (error || !user || !session) {
    return { response: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }), admin: null as null };
  }

  const db = createServiceClient();
  let sessionId = "";
  try {
    const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString("utf8"));
    sessionId = typeof claims.session_id === "string" ? claims.session_id : "";
  } catch {}
  const hasDeviceSession = async (role: "server" | "owner") => {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return false;
    const { data } = await db.from("manager_ssh_sessions").select("session_id")
      .eq("session_id", sessionId).eq("user_id", user.id).eq("role", role)
      .is("revoked_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    return !!data;
  };
  if (user.app_metadata?.role === "admin") {
    if (!(await hasDeviceSession("server"))) {
      return { response: NextResponse.json({ error: "Server Owner cần xác minh Gmail và Device ID." }, { status: 403 }), admin: null as null };
    }
    return { response: null, admin: { user, db, role: "owner" as const, permissions: ["*"] as string[], profile: null } };
  }

  if (user.app_metadata?.role === "admin_owner") {
    if (!(await hasDeviceSession("owner"))) return { response: NextResponse.json({ error: "Owner cần xác minh Gmail và Device ID." }, { status: 403 }), admin: null as null };
    if (!permission) {
      return { response: NextResponse.json({ error: "Chỉ Chủ server mới có quyền thực hiện thao tác này." }, { status: 403 }), admin: null as null };
    }
    const { data: profile, error: profileError } = await db
      .from("manager_owner_accounts")
      .select("user_id,username,admin_tag,display_name,avatar_url,ssh_fingerprint,permissions,delegated_permissions,active")
      .eq("user_id", user.id).eq("active", true).maybeSingle();
    if (profileError || !profile) {
      return { response: NextResponse.json({ error: "Tài khoản Owner đã bị khóa hoặc không còn quyền truy cập." }, { status: 403 }), admin: null as null };
    }
    const permissions = Array.isArray(profile.permissions) ? profile.permissions.filter((x: unknown): x is string => typeof x === "string") : [];
    const implied: Record<string, string[]> = {
      "keys.view":["keys.manage"], "products.view":["products.manage"], "devices.view":["devices.manage"],
      "getkey.view":["getkey.manage"], "shortlinks.view":["shortlinks.manage"]
    };
    if (permission === "approvals.review") return { response: NextResponse.json({ error: "Chỉ Server Owner mới được duyệt yêu cầu." }, { status: 403 }), admin: null as null };
    const granted = permission === "approvals.request" || permission === "security.view" || permissions.includes(permission) || permissions.includes("*") || (implied[permission] || []).some(p => permissions.includes(p));
    if (!granted) return { response: NextResponse.json({ error: "Bạn không được cấp quyền thực hiện thao tác này." }, { status: 403 }), admin: null as null };
    return { response: null, admin: { user, db, role: "manager_owner" as const, permissions, profile } };
  }

  if (user.app_metadata?.role !== "admin_sub" || !permission) {
    return { response: NextResponse.json({ error: "Bạn không được cấp quyền thực hiện thao tác này." }, { status: 403 }), admin: null as null };
  }

  const { data: profile, error: profileError } = await db
    .from("manager_subaccounts")
    .select("user_id,username,admin_tag,display_name,avatar_url,permissions,assigned_product_ids,owner_id,active")
    .eq("user_id", user.id).eq("active", true).maybeSingle();
  if (profileError || !profile) {
    return { response: NextResponse.json({ error: "Tài khoản Modder đã bị khóa hoặc không còn quyền truy cập." }, { status: 403 }), admin: null as null };
  }

  const permissions = Array.isArray(profile.permissions) ? profile.permissions.filter((x: unknown): x is string => typeof x === "string") : [];
  const implied: Record<string, string[]> = {
    "keys.view":["keys.manage"], "products.view":["products.manage"], "devices.view":["devices.manage"],
    "getkey.view":["getkey.manage"], "shortlinks.view":["shortlinks.manage"]
  };
  const granted = permissions.includes(permission) || permissions.includes("*") || (implied[permission] || []).some(p => permissions.includes(p));
  if (!granted) return { response: NextResponse.json({ error: "Bạn không được cấp quyền thực hiện thao tác này." }, { status: 403 }), admin: null as null };
  return { response: null, admin: { user, db, role: "subadmin" as const, permissions, profile } };
}
