import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

const TABLES = ["product_categories", "products", "license_keys", "license_key_products", "license_devices", "getkey_link_pool", "license_shortlink_jobs", "license_shortlinks", "security_events", "product_releases", "api_access_keys", "webhook_endpoints", "webhook_deliveries", "scheduled_tasks", "license_key_groups", "license_key_group_items", "product_feature_flags", "mroc_system_settings", "mroc_changelog", "mroc_gift_codes", "mroc_gift_redemptions", "mroc_referral_codes", "mroc_referral_events", "mroc_events", "admin_approval_requests", "system_maintenance", "maintenance_events", "global_device_bans", "admin_activity_logs", "admin_notifications", "admin_dashboard_preferences", "api_access_key_usage", "manager_account_preferences", "manager_workspaces", "manager_plugin_installations", "manager_announcements", "manager_announcement_reads", "kanban_boards", "kanban_columns", "kanban_cards", "manager_assets", "checklist_lists", "checklist_items", "checklist_templates", "manager_owner_accounts", "manager_subaccounts", "manager_chat_messages", "manager_chat_polls", "manager_chat_poll_options", "manager_chat_poll_votes", "manager_posts", "support_tickets", "support_ticket_messages", "manager_customers", "manager_billing_records", "manager_incidents", "manager_experiments", "manager_content_pages", "manager_pricing_plans", "manager_product_dependencies", "manager_incident_events", "manager_api_schemas", "manager_integrations", "manager_faq_entries", "manager_data_export_profiles", "manager_api_consumers", "manager_media_assets" ] as const;

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const view = request.nextUrl.searchParams.get("view") || "activity";

  if (view === "preferences") {
    const { data, error } = await db.from("admin_dashboard_preferences").select("*").eq("user_id", gate.admin!.user.id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ preferences: data });
  }
  if (view === "expiring") {
    const now = new Date();
    const until = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const { data, error } = await db.from("license_keys")
      .select("id,key,status,expires_at,created_at")
      .eq("status", "active")
      .gt("expires_at", now.toISOString())
      .lte("expires_at", until.toISOString())
      .order("expires_at", { ascending: true })
      .limit(500);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rows: data ?? [] });
  }
  if (view === "getkey-history") {
    const { data, error } = await db.from("getkey_link_pool").select("id,product_id,short_url,created_at,claimed_at,created_by").order("claimed_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(300);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rows: data ?? [] });
  }
  if (view === "search") {
    const q = (request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) || "").replace(/[^a-zA-Z0-9 _-]/g, " ");
    if (q.length < 2) return NextResponse.json({ keys: [], products: [], devices: [] });
    const [keys, products, devices] = await Promise.all([
      db.from("license_keys").select("id,key,status,created_at,expires_at").ilike("key", "%" + q + "%").limit(30),
      db.from("products").select("id,name,product_id,is_active,current_version").or("name.ilike.%"+q+"%,product_id.ilike.%"+q+"%").limit(30),
      db.from("license_devices").select("id,device_id,device_name,license_id,last_seen_at,revoked").or("device_id.ilike.%"+q+"%,device_name.ilike.%"+q+"%").limit(30),
    ]);
    const err = keys.error || products.error || devices.error;
    if (err) return NextResponse.json({ error: err.message }, { status: 500 });
    return NextResponse.json({ keys: keys.data ?? [], products: products.data ?? [], devices: devices.data ?? [] });
  }
  if (view === "activity") {
    const { data, error } = await db.from("admin_activity_logs").select("id,action,entity_type,entity_id,summary,created_at").order("created_at", { ascending: false }).limit(100);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rows: data ?? [] });
  }
  if (view === "notifications") {
    const { data, error } = await db.from("admin_notifications").select("*").order("created_at", { ascending: false }).limit(100);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rows: data ?? [] });
  }
  if (view === "backups") {
    const { data, error } = await db.from("admin_backup_snapshots").select("id,label,created_at,restored_at").order("created_at", { ascending: false }).limit(50);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rows: data ?? [] });
  }
  if (view === "metrics") {
    const [keys, products, devices, pool, claimed] = await Promise.all([
      db.from("license_keys").select("id,status,created_at", { count: "exact" }),
      db.from("products").select("id,is_active", { count: "exact" }),
      db.from("license_devices").select("id", { count: "exact" }).eq("revoked", false),
      db.from("getkey_link_pool").select("id", { count: "exact" }).is("claimed_at", null),
      db.from("getkey_link_pool").select("id", { count: "exact" }).not("claimed_at", "is", null),
    ]);
    const errors = [keys.error, products.error, devices.error, pool.error, claimed.error].filter(Boolean);
    if (errors.length) return NextResponse.json({ error: errors[0]!.message }, { status: 500 });
    return NextResponse.json({
      keys: keys.count ?? 0, activeKeys: (keys.data ?? []).filter((x) => x.status === "active").length,
      products: products.count ?? 0, activeProducts: (products.data ?? []).filter((x) => x.is_active).length,
      devices: devices.count ?? 0, getkeyAvailable: pool.count ?? 0, getkeyClaimed: claimed.count ?? 0,
    });
  }
  if (view === "export") {
    const payload: Record<string, unknown> = {};
    for (const table of TABLES) {
      const { data, error } = await db.from(table).select("*").limit(10000);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      payload[table] = data ?? [];
    }
    return NextResponse.json({ exported_at: new Date().toISOString(), version: 1, payload }, {
      headers: { "Content-Disposition": 'attachment; filename="MR0C-backup.json"', "Cache-Control": "no-store" },
    });
  }
  return NextResponse.json({ error: "View không hợp lệ." }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const body = await request.json().catch(() => ({}));
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "notification") {
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 1000) : "";
    const kind = ["info", "success", "warning", "error"].includes(body.kind) ? body.kind : "info";
    if (!title || !message) return NextResponse.json({ error: "Nhập tiêu đề và nội dung thông báo." }, { status: 400 });
    const { data, error } = await db.from("admin_notifications").insert({ title, message, kind, created_by: gate.admin!.user.id }).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ notification: data }, { status: 201 });
  }

  if (action === "backup") {
    const payload: Record<string, unknown> = {};
    for (const table of TABLES) {
      const { data, error } = await db.from(table).select("*").limit(10000);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      payload[table] = data ?? [];
    }
    const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 120) : "MR0C Backup " + new Date().toLocaleString("vi-VN");
    const { data, error } = await db.from("admin_backup_snapshots").insert({ label, payload, created_by: gate.admin!.user.id }).select("id,label,created_at").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await db.from("admin_activity_logs").insert({ action: "backup", entity_type: "backup", entity_id: data.id, summary: "Tạo bản sao lưu", actor_id: gate.admin!.user.id });
    return NextResponse.json({ backup: data }, { status: 201 });
  }

  if (action === "import-backup") {
    const payload = body.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json({ error: "Nội dung file sao lưu không hợp lệ." }, { status: 400 });
    }
    for (const table of TABLES) {
      if (payload[table] !== undefined && !Array.isArray(payload[table])) {
        return NextResponse.json({ error: "Dữ liệu bảng " + table + " không hợp lệ." }, { status: 400 });
      }
    }
    const label = typeof body.label === "string" ? ("Imported: " + body.label).slice(0, 120) : "Imported backup";
    const { data, error } = await db.from("admin_backup_snapshots").insert({ label, payload, created_by: gate.admin!.user.id }).select("id,label,created_at").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ backup: data }, { status: 201 });
  }

  if (action === "restore") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "Thiếu ID bản sao lưu." }, { status: 400 });
    const { data: backup, error } = await db.from("admin_backup_snapshots").select("payload").eq("id", id).single();
    if (error || !backup) return NextResponse.json({ error: "Không tìm thấy bản sao lưu." }, { status: 404 });
    const payload = backup.payload as Record<string, unknown>;
    const restoreOrder = ["product_categories", "products", "license_keys", "license_key_products", "license_devices", "getkey_link_pool", "license_shortlink_jobs", "license_shortlinks", "security_events", "product_releases", "api_access_keys", "webhook_endpoints", "webhook_deliveries", "scheduled_tasks", "license_key_groups", "license_key_group_items", "product_feature_flags", "mroc_system_settings", "mroc_changelog", "mroc_gift_codes", "mroc_gift_redemptions", "mroc_referral_codes", "mroc_referral_events", "mroc_events", "admin_approval_requests", "system_maintenance", "maintenance_events", "global_device_bans", "admin_activity_logs", "admin_notifications", "admin_dashboard_preferences", "api_access_key_usage", "manager_account_preferences", "manager_workspaces", "manager_plugin_installations", "manager_announcements", "manager_announcement_reads", "kanban_boards", "kanban_columns", "kanban_cards", "manager_assets", "checklist_lists", "checklist_items", "checklist_templates", "manager_owner_accounts", "manager_subaccounts", "manager_chat_messages", "manager_chat_polls", "manager_chat_poll_options", "manager_chat_poll_votes", "manager_posts", "support_tickets", "support_ticket_messages", "manager_customers", "manager_billing_records", "manager_incidents", "manager_incident_events", "manager_experiments", "manager_content_pages", "manager_pricing_plans", "manager_product_dependencies", "manager_api_schemas", "manager_integrations", "manager_faq_entries", "manager_data_export_profiles", "manager_api_consumers", "manager_media_assets"] as const;
    for (const table of restoreOrder) {
      const rows = payload[table];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const conflict = table === "mroc_system_settings" ? "setting_key" : table === "license_key_group_items" ? "group_id,license_id" : ["admin_dashboard_preferences","manager_account_preferences","manager_owner_accounts","manager_subaccounts"].includes(table) ? "user_id" : table === "api_access_key_usage" ? "api_key_id,window_start" : "id";
      const { error: restoreError } = await db.from(table).upsert(rows, { onConflict: conflict });
      if (restoreError) return NextResponse.json({ error: "Khôi phục " + table + " thất bại: " + restoreError.message }, { status: 500 });
    }
    await db.from("admin_backup_snapshots").update({ restored_at: new Date().toISOString() }).eq("id", id);
    await db.from("admin_activity_logs").insert({ action: "restore", entity_type: "backup", entity_id: id, summary: "Khôi phục bản sao lưu (gộp dữ liệu, không xóa dữ liệu hiện có)", actor_id: gate.admin!.user.id });
    return NextResponse.json({ ok: true, message: "Đã khôi phục dữ liệu từ bản sao lưu. Dữ liệu mới hơn không bị xóa." });
  }
  return NextResponse.json({ error: "Action không hợp lệ." }, { status: 400 });
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const body = await request.json().catch(() => ({}));
  if (body.action === "read-notification" && typeof body.id === "string") {
    const { error } = await db.from("admin_notifications").update({ read_at: new Date().toISOString() }).eq("id", body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "preferences") {
    const theme = ["dark", "light", "system"].includes(body.theme) ? body.theme : "dark";
    const widgets = Array.isArray(body.widgets) ? body.widgets.filter((x: unknown) => ["stats", "recent_activity", "notifications", "analytics"].includes(String(x))) : ["stats", "recent_activity", "notifications"];
    const { error } = await db.from("admin_dashboard_preferences").upsert({ user_id: gate.admin!.user.id, theme, layout: { widgets }, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, theme, widgets });
  }
  return NextResponse.json({ error: "Action không hợp lệ." }, { status: 400 });
}
