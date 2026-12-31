import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { getNextCronRun } from "@/lib/scheduler";
import { deliverWebhook } from "@/lib/webhooks";

export const dynamic = "force-dynamic";
const TABLES = ["products","license_keys","license_key_products","license_devices","getkey_link_pool","license_shortlink_jobs","security_events","product_releases","api_access_keys","webhook_endpoints","webhook_deliveries","scheduled_tasks","license_key_groups","license_key_group_items","product_categories","product_feature_flags","mroc_system_settings","mroc_changelog","admin_approval_requests","system_maintenance","maintenance_events","admin_activity_logs","admin_notifications","admin_dashboard_preferences"] as const;

async function executeTask(db: any, task: any) {
  if (task.task_type === "backup") {
    const payload: Record<string, unknown> = {};
    for (const table of TABLES) {
      const { data, error } = await db.from(table).select("*").limit(10000);
      if (error) throw new Error("Backup " + table + ": " + error.message);
      payload[table] = data || [];
    }
    const { error } = await db.from("admin_backup_snapshots").insert({
      label: "Tự động: " + task.name + " · " + new Date().toLocaleString("vi-VN"),
      payload, created_by: task.created_by,
    });
    if (error) throw new Error("Không lưu được bản sao lưu: " + error.message);
    return "Đã tạo bản sao lưu tự động.";
  }
  if (task.task_type === "cleanup") {
    const cutoff30 = new Date(Date.now() - 30 * 86400000).toISOString();
    const cutoff90 = new Date(Date.now() - 90 * 86400000).toISOString();
    const cutoff365 = new Date(Date.now() - 365 * 86400000).toISOString();
    const results = await Promise.all([
      db.from("webhook_deliveries").delete().lt("created_at", cutoff90),
      db.from("api_access_key_usage").delete().lt("window_start", cutoff30),
      db.from("security_events").delete().lt("created_at", cutoff365),
      db.from("admin_activity_logs").delete().lt("created_at", cutoff365),
      db.from("maintenance_events").delete().lt("created_at", cutoff365),
    ]);
    const error = results.find((x: any) => x.error)?.error;
    if (error) throw new Error("Dọn dữ liệu thất bại: " + error.message);
    return "Đã dọn dữ liệu nhật ký cũ.";
  }
  if (task.task_type === "report") {
    const [keys, products, pending, failures] = await Promise.all([
      db.from("license_keys").select("id", { count: "exact", head: true }),
      db.from("products").select("id", { count: "exact", head: true }).eq("is_active", true),
      db.from("getkey_link_pool").select("id", { count: "exact", head: true }).is("claimed_at", null),
      db.from("webhook_deliveries").select("id", { count: "exact", head: true }).eq("success", false),
    ]);
    const error = [keys, products, pending, failures].find((x: any) => x.error)?.error;
    if (error) throw new Error("Tạo báo cáo thất bại: " + error.message);
    const message = "License: " + (keys.count || 0) + " · Sản phẩm hoạt động: " + (products.count || 0) + " · Link GetKey còn: " + (pending.count || 0) + " · Webhook chưa gửi thành công: " + (failures.count || 0);
    const { error: insertError } = await db.from("admin_notifications").insert({ title: "Báo cáo MR0C tự động", message, kind: "info", created_by: task.created_by });
    if (insertError) throw new Error("Không lưu được báo cáo: " + insertError.message);
    return message;
  }
  throw new Error("Loại tác vụ không được hỗ trợ.");
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  const supplied = auth?.startsWith("Bearer ") ? auth.slice(7) : request.headers.get("x-cron-secret");
  const validSecret = Boolean(
    secret && supplied &&
    Buffer.byteLength(secret) === Buffer.byteLength(supplied) &&
    timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))
  );
  if (!validSecret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = createServiceClient();
  const results: Record<string, number> = { delivered: 0, retried: 0, failed: 0, tasks: 0 };
  const { data: deliveries, error: queueError } = await db.rpc("claim_webhook_deliveries", { p_limit: 20 });
  if (queueError) return NextResponse.json({ error: "Không thể nhận hàng đợi webhook." }, { status: 500 });
  for (const delivery of deliveries || []) {
    const outcome = await deliverWebhook(db, delivery);
    if (outcome === "delivered") results.delivered++;
    else if (outcome === "retry") results.retried++;
    else if (outcome === "failed" || outcome === "blocked") results.failed++;
  }
  const { data: tasks, error: taskError } = await db.rpc("claim_due_scheduled_tasks", { p_limit: 10 });
  if (taskError) return NextResponse.json({ error: "Không thể nhận lịch tác vụ." }, { status: 500 });
  for (const task of tasks || []) {
    let status = "success";
    try { await executeTask(db, task); }
    catch (error) { status = "error"; console.error("Scheduled task failed:", task.id, error); }
    const next = getNextCronRun(task.schedule, task.timezone || "Asia/Ho_Chi_Minh", new Date());
    await db.from("scheduled_tasks").update({
      last_run_at: new Date().toISOString(), next_run_at: next,
      last_status: status, locked_at: null,
    }).eq("id", task.id);
    results.tasks++;
  }
  return NextResponse.json({ ok: true, processed: results, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
