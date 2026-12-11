import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdmin("security.view");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [products, webhooks, tasks, backup, maintenance] = await Promise.all([
    db.from("products").select("product_id,name,is_active,health_status,health_checked_at"),
    db.from("webhook_deliveries").select("id", { count: "exact", head: true }).eq("success", false).gte("created_at", since),
    db.from("scheduled_tasks").select("id,last_status,is_active").eq("is_active", true),
    db.from("admin_backup_snapshots").select("created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("system_maintenance").select("manual_enabled,enabled,starts_at,ends_at").eq("id", 1).maybeSingle()
  ]);

  const queryError = products.error || webhooks.error || tasks.error || backup.error || maintenance.error;
  if (queryError) {
    console.error("[MR0C System Health] source query failed:", queryError.code || "unknown");
    return NextResponse.json({ error: "Không thể tổng hợp đầy đủ dữ liệu sức khỏe hệ thống." }, { status: 503 });
  }
  const failedTasks = (tasks.data || []).filter(task => task.last_status === "error" || task.last_status === "failed").length;
  const unhealthyProducts = (products.data || []).filter(product =>
    product.is_active && product.health_status === "unhealthy"
  ).length;
  const unknownProducts = (products.data || []).filter(product =>
    product.is_active && product.health_status !== "healthy" && product.health_status !== "unhealthy"
  ).length;
  const webhookFailures = webhooks.count || 0;
  const backupAgeHours = backup.data?.created_at
    ? Math.max(0, (Date.now() - new Date(backup.data.created_at).getTime()) / 3600000)
    : null;
  const backupStale = backupAgeHours === null || backupAgeHours > 24;
  const penalties = {
    products: Math.min(45, unhealthyProducts * 15 + unknownProducts * 5),
    webhooks: Math.min(25, webhookFailures * 5),
    tasks: Math.min(20, failedTasks * 10),
    backup: backupStale ? 15 : 0
  };
  const score = Math.max(0, 100 - Object.values(penalties).reduce((sum, value) => sum + value, 0));
  const m = maintenance.data;
  const now = Date.now();
  const scheduledMaintenance = !!m?.enabled &&
    (!m.starts_at || new Date(m.starts_at).getTime() <= now) &&
    (!m.ends_at || new Date(m.ends_at).getTime() > now);

  return NextResponse.json({
    score,
    status: score >= 90 ? "healthy" : score >= 70 ? "degraded" : "critical",
    generated_at: new Date().toISOString(),
    checks: {
      products: { total: products.data?.length || 0, unhealthy: unhealthyProducts, unknown: unknownProducts },
      webhooks: { failed_last_24h: webhookFailures },
      automation: { active_tasks: tasks.data?.length || 0, failed_tasks: failedTasks },
      backup: { last_created_at: backup.data?.created_at || null, age_hours: backupAgeHours, stale: backupStale },
      maintenance: { active: !!m?.manual_enabled || scheduledMaintenance }
    },
    penalties
  });
}
