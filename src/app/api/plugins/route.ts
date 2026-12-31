import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

async function readBody(request: NextRequest): Promise<Record<string, any>> {
  const value = await request.json().catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

const CATALOG = [
  { id: "license-analytics", name: "License Analytics", version: "1.0.0", category: "Analytics", description: "Báo cáo License, thiết bị, GetKey và sản phẩm.", action: "analytics", actionLabel: "Mở Analytics" },
  { id: "security-audit", name: "Security Audit", version: "1.0.0", category: "Security", description: "Theo dõi sự kiện bảo mật, đăng nhập SSH và phê duyệt.", action: "governance", actionLabel: "Mở Security Center" },
  { id: "automation-suite", name: "Automation Suite", version: "1.0.0", category: "Automation", description: "Quản lý lịch tác vụ, báo cáo và webhook tự động.", action: "tasks", actionLabel: "Mở Automation Center" },
  { id: "release-manager", name: "Release Manager", version: "1.0.0", category: "Developer", description: "Quản lý phiên bản, changelog và thông tin phát hành.", action: "releases", actionLabel: "Mở Release Center" },
  { id: "workspace-tools", name: "Workspace Tools", version: "1.0.0", category: "Workspace", description: "Kanban, checklist, thư viện ảnh và thông báo.", action: "workspace", actionLabel: "Mở Workspace" },
  { id: "api-integrations", name: "API Integrations", version: "1.0.0", category: "Developer", description: "API keys, webhook endpoints và lịch sử gửi.", action: "api", actionLabel: "Mở API Center" },
  { id: "device-control", name: "Device Control", version: "1.0.0", category: "Operations", description: "Quản lý thiết bị, thu hồi và cấm thiết bị toàn hệ thống.", action: "devices", actionLabel: "Mở Device Manager" }
] as const;

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db
    .from("manager_plugin_installations")
    .select("plugin_id,installed_at,updated_at,settings")
    .eq("user_id", gate.admin!.user.id);
  if (error) return NextResponse.json({ error: "Không tải được Plugin Marketplace." }, { status: 500 });
  const installed = new Map((data || []).map(row => [row.plugin_id, row]));
  return NextResponse.json({
    plugins: CATALOG.map(plugin => ({
      ...plugin,
      installed: installed.has(plugin.id),
      installed_at: installed.get(plugin.id)?.installed_at || null
    })),
    execution: "built-in-only"
  });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await readBody(request);
  const pluginId = typeof body.plugin_id === "string" ? body.plugin_id : "";
  const plugin = CATALOG.find(item => item.id === pluginId);
  if (!plugin) return NextResponse.json({ error: "Plugin không có trong danh mục đã xác minh." }, { status: 400 });
  const db = gate.admin!.db;
  if (body.action === "install") {
    const { error } = await db.from("manager_plugin_installations").upsert({
      plugin_id: plugin.id,
      user_id: gate.admin!.user.id,
      updated_at: new Date().toISOString()
    }, { onConflict: "plugin_id,user_id" });
    if (error) return NextResponse.json({ error: "Không thể cài plugin." }, { status: 500 });
    return NextResponse.json({ ok: true, installed: true, plugin_id: plugin.id });
  }
  if (body.action === "uninstall") {
    const { error } = await db.from("manager_plugin_installations")
      .delete().eq("plugin_id", plugin.id).eq("user_id", gate.admin!.user.id);
    if (error) return NextResponse.json({ error: "Không thể gỡ plugin." }, { status: 500 });
    return NextResponse.json({ ok: true, installed: false, plugin_id: plugin.id });
  }
  return NextResponse.json({ error: "Thao tác không hợp lệ." }, { status: 400 });
}
