import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { requireAdmin } from "@/lib/admin";
import { validateWebhookUrl, queueWebhookEvent } from "@/lib/webhooks";
import { getNextCronRun, isValidCron } from "@/lib/scheduler";

export const dynamic = "force-dynamic";
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const view = request.nextUrl.searchParams.get("view") || "overview";
  const views: Record<string, { table: string; columns: string; order?: string }> = {
    security: { table: "security_events", columns: "id,event_type,severity,summary,actor_id,created_at", order: "created_at" },
    releases: { table: "product_releases", columns: "id,product_id,version,title,notes,is_latest,min_supported_version,released_at", order: "released_at" },
    api: { table: "api_access_keys", columns: "id,name,key_prefix,scopes,rate_limit_per_minute,is_active,expires_at,last_used_at,created_at,revoked_at", order: "created_at" },\n    "product-api-links": { table: "manager_product_api_links", columns: "id,product_id,token_prefix,status,created_at,revoked_at,last_used_at", order: "created_at" },
    webhooks: { table: "webhook_endpoints", columns: "id,name,endpoint_url,events,is_active,created_at,updated_at", order: "created_at" },
    deliveries: { table: "webhook_deliveries", columns: "id,endpoint_id,event_type,response_status,success,attempt_count,response_excerpt,last_error,next_attempt_at,delivered_at,created_at", order: "created_at" },
    tasks: { table: "scheduled_tasks", columns: "id,name,task_type,schedule,timezone,config,is_active,last_run_at,next_run_at,last_status,created_at", order: "created_at" },
    groups: { table: "license_key_groups", columns: "id,name,description,color,created_at", order: "created_at" },
    categories: { table: "product_categories", columns: "id,name,description,sort_order,created_at", order: "sort_order" },
    changelog: { table: "mroc_changelog", columns: "id,version,title,content,published,created_at", order: "created_at" },
    approvals: { table: "admin_approval_requests", columns: "id,action_type,summary,status,requested_by,reviewed_by,reviewed_at,created_at,requester_role,requester_name,request_note,rejection_reason,review_note", order: "created_at" },
    flags: { table: "product_feature_flags", columns: "id,product_id,flag_key,label,description,is_enabled,updated_at", order: "updated_at" },
  };
  if (view === "overview") {
    const tables = ["security_events","product_releases","api_access_keys","webhook_endpoints","scheduled_tasks","license_key_groups","product_categories","product_feature_flags","mroc_changelog","admin_approval_requests"];
    const counts = await Promise.all(tables.map((t) => db.from(t).select("id", { count: "exact", head: true })));
    const err = counts.find(x => x.error)?.error;
    if (err) return fail(err.message, 500);
    return NextResponse.json({ counts: Object.fromEntries(tables.map((t,i) => [t, counts[i].count || 0])) });
  }
  const config = views[view];
  if (!config) return fail("Mục dữ liệu không hợp lệ.");
  let query = db.from(config.table).select(config.columns).limit(200);
  if (config.order) query = query.order(config.order, { ascending: false });
  const { data, error } = await query;
  if (error) return fail(error.message, 500);
  return NextResponse.json({ rows: data || [] });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const userId = gate.admin!.user.id;
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  await db.from("security_events").insert({
    event_type: action || "admin_post",
    severity: action.includes("revoke") || action.includes("delete") ? "warning" : "info",
    summary: "Quản trị viên thực hiện: " + (action || "yêu cầu quản trị"),
    actor_id: userId,
    details: { action },
  });

  if (action === "create-product-api-link") {
    const product_id = String(body.product_id || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(product_id)) return fail("Product ID không hợp lệ.");
    const { data: product, error: productError } = await db.from("products").select("product_id").eq("product_id", product_id).maybeSingle();
    if (productError || !product) return fail("Không tìm thấy sản phẩm.", 404);
    const token = randomBytes(36).toString("base64url");
    const { data, error } = await db.from("manager_product_api_links").insert({
      product_id, token_hash: createHash("sha256").update(token).digest("hex"),
      token_prefix: token.slice(0, 10) + "…", created_by: userId, status: "active"
    }).select("id,product_id,token_prefix,status,created_at").single();
    if (error) return fail(error.message, 500);
    await db.from("admin_activity_logs").insert({ action: "create", entity_type: "product_api_link", entity_id: data.id, summary: "Tạo API Link cho sản phẩm " + product_id, actor_id: userId });
    return NextResponse.json({ link: data, secret: token }, { status: 201 });
  }

  if (action === "create-api-key") {
    const name = String(body.name || "").trim().slice(0, 80);
    if (!name) return fail("Nhập tên khóa API.");
    const secret = "mroc_" + randomBytes(30).toString("base64url");
    const { data, error } = await db.from("api_access_keys").insert({
      name, key_prefix: secret.slice(0, 13), key_hash: createHash("sha256").update(secret).digest("hex"),
      scopes: (() => { const values = (Array.isArray(body.scopes) ? body.scopes : typeof body.scopes === "string" ? body.scopes.split(",") : []).map((x: unknown) => String(x).trim()).filter((x: string) => x === "*" || /^[a-z0-9:_-]{1,64}$/i.test(x)).slice(0, 20); return values.length ? values : ["products:read"]; })(),
      rate_limit_per_minute: Math.min(10000, Math.max(1, Number(body.rate_limit_per_minute) || 60)),
      expires_at: body.expires_at || null, created_by: userId,
    }).select("id,name,key_prefix,created_at").single();
    if (error) return fail(error.message, 500);
    await db.from("admin_activity_logs").insert({ action: "create", entity_type: "api_key", entity_id: data.id, summary: "Tạo khóa API: " + name, actor_id: userId });
    return NextResponse.json({ api_key: data, secret }, { status: 201 });
  }

  if (action === "create-webhook") {
    const name = String(body.name || "").trim().slice(0, 80);
    const endpoint = String(body.endpoint_url || "").trim();
    if (!name) return fail("Nhập tên webhook.");
    const unsafe = await validateWebhookUrl(endpoint);
    if (unsafe) return fail(unsafe);
    const secret = randomBytes(32).toString("hex");
    const { data, error } = await db.from("webhook_endpoints").insert({ name, endpoint_url: endpoint, signing_secret: secret, events: Array.isArray(body.events) ? body.events.filter((x: unknown) => typeof x === "string").slice(0, 30) : [], created_by: userId }).select("id,name,endpoint_url,events,is_active,created_at").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ webhook: data, signing_secret: secret }, { status: 201 });
  }

  if (action === "create-release") {
    const product_id = String(body.product_id || "");
    const version = String(body.version || "").trim().slice(0, 40);
    const title = String(body.title || "").trim().slice(0, 120);
    if (!product_id || !version || !title) return fail("Chọn sản phẩm và nhập phiên bản, tiêu đề.");
    const { data: product, error: productError } = await db.from("products").select("product_id").eq("product_id", product_id).maybeSingle();
    if (productError || !product) return fail("Không tìm thấy sản phẩm.", 404);
    const { data, error } = await db.from("product_releases").insert({ product_id, version, title, notes: String(body.notes || "").slice(0, 5000), min_supported_version: body.min_supported_version || null, is_latest: true, created_by: userId }).select("*").single();
    if (error) return fail(error.message, 500);
    await db.from("product_releases").update({ is_latest: false }).eq("product_id", product_id).neq("id", data.id);
    await db.from("products").update({ current_version: version }).eq("product_id", product_id);
    await queueWebhookEvent(db, "release.published", { product_id, version, title, release_id: data.id });
    return NextResponse.json({ release: data }, { status: 201 });
  }

  if (action === "create-task") {
    const name = String(body.name || "").trim().slice(0, 100);
    const task_type = String(body.task_type || "");
    const schedule = String(body.schedule || "").trim().slice(0, 100);
    const timezone = typeof body.timezone === "string" ? body.timezone : "Asia/Ho_Chi_Minh";
    if (!name || !isValidCron(schedule) || !["backup","cleanup","report"].includes(task_type)) return fail("Thông tin lịch không hợp lệ. Dùng cron 5 trường, ví dụ 0 2 * * *.");
    const next_run_at = getNextCronRun(schedule, timezone);
    if (!next_run_at) return fail("Không tính được thời điểm chạy tiếp theo. Kiểm tra múi giờ và lịch cron.");
    const { data, error } = await db.from("scheduled_tasks").insert({ name, task_type, schedule, timezone, next_run_at, config: body.config && typeof body.config === "object" ? body.config : {}, created_by: userId }).select("*").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ task: data }, { status: 201 });
  }

  if (action === "create-group") {
    const name = String(body.name || "").trim().slice(0, 100);
    if (!name) return fail("Nhập tên nhóm khóa.");
    const { data, error } = await db.from("license_key_groups").insert({ name, description: String(body.description || "").slice(0, 500), color: /^#[0-9a-f]{6}$/i.test(body.color || "") ? body.color : "#64748b", created_by: userId }).select("*").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ group: data }, { status: 201 });
  }

  if (action === "create-category") {
    const name = String(body.name || "").trim().slice(0, 80);
    if (!name) return fail("Nhập tên danh mục.");
    const { data, error } = await db.from("product_categories").insert({ name, description: String(body.description || "").slice(0, 500), sort_order: Number(body.sort_order) || 0 }).select("*").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ category: data }, { status: 201 });
  }

  if (action === "create-changelog") {
    const version = String(body.version || "").trim().slice(0, 40);
    const title = String(body.title || "").trim().slice(0, 120);
    if (!version || !title) return fail("Nhập phiên bản và tiêu đề cập nhật.");
    const { data, error } = await db.from("mroc_changelog").insert({ version, title, content: String(body.content || "").slice(0, 10000), published: body.published !== false, created_by: userId }).select("*").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ entry: data }, { status: 201 });
  }

  if (action === "request-approval") {
    const action_type = String(body.action_type || "").slice(0, 60);
    const summary = String(body.summary || "").trim().slice(0, 300);
    if (!action_type || !summary || !body.payload || typeof body.payload !== "object") return fail("Thông tin yêu cầu xác nhận không hợp lệ.");
    const { data, error } = await db.from("admin_approval_requests").insert({ action_type, summary, payload: body.payload, requested_by: userId }).select("*").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ request: data }, { status: 201 });
  }
  if (action === "test-webhook") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return fail("Thiếu webhook ID.");
    const { data: endpoint, error: endpointError } = await db.from("webhook_endpoints").select("id,is_active").eq("id", id).maybeSingle();
    if (endpointError || !endpoint || !endpoint.is_active) return fail("Webhook không tồn tại hoặc đang tắt.", 404);
    const { data, error } = await db.from("webhook_deliveries").insert({
      endpoint_id: id, event_type: "webhook.test", payload: { message: "MR0C webhook test", requested_at: new Date().toISOString() },
      attempt_count: 0, success: false, next_attempt_at: new Date().toISOString(),
    }).select("id").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true, delivery_id: data.id }, { status: 201 });
  }
  return fail("Thao tác không được hỗ trợ.");
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const userId = gate.admin!.user.id;
  const body = await request.json().catch(() => ({}));
  await db.from("security_events").insert({
    event_type: String(body.action || "admin_patch"),
    severity: "warning",
    summary: "Quản trị viên thay đổi cấu hình: " + String(body.action || "không xác định"),
    actor_id: userId,
    details: { action: String(body.action || "") },
  });
  if (body.action === "revoke-product-api-link" && typeof body.id === "string") {
    const { data, error } = await db.from("manager_product_api_links").update({ status: "revoked", revoked_at: new Date().toISOString() }).eq("id", body.id).eq("status", "active").select("id").maybeSingle();
    if (error) return fail(error.message, 500);
    if (!data) return fail("API Link không tồn tại hoặc đã thu hồi.", 404);
    await db.from("admin_activity_logs").insert({ action: "revoke", entity_type: "product_api_link", entity_id: body.id, summary: "Thu hồi Product API Link", actor_id: userId });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "revoke-api-key" && typeof body.id === "string") {
    const { error } = await db.from("api_access_keys").update({ is_active: false, revoked_at: new Date().toISOString() }).eq("id", body.id);
    if (error) return fail(error.message, 500);
    await db.from("admin_activity_logs").insert({ action: "revoke", entity_type: "api_key", entity_id: body.id, summary: "Thu hồi khóa API", actor_id: userId });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "toggle-feature" && typeof body.product_id === "string" && typeof body.flag_key === "string") {
    const { data, error } = await db.from("product_feature_flags").upsert({ product_id: body.product_id, flag_key: body.flag_key, label: String(body.label || body.flag_key).slice(0, 100), description: String(body.description || "").slice(0, 500), is_enabled: Boolean(body.is_enabled), updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "product_id,flag_key" }).select("*").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ flag: data });
  }
  if (body.action === "review-approval" && typeof body.id === "string" && ["approved","rejected"].includes(body.status)) {
    const reason = String(body.reason || "").trim().slice(0, 1000);
    if (body.status === "rejected" && !reason) return fail("Bắt buộc nhập lý do từ chối.");
    const { data, error } = await db.from("admin_approval_requests").update({ status: body.status, reviewed_by: userId, reviewed_at: new Date().toISOString(), rejection_reason: body.status === "rejected" ? reason : null, review_note: body.status === "approved" ? (reason || null) : null }).eq("id", body.id).eq("status", "pending").select("id").maybeSingle();
    if (error) return fail(error.message, 500);
    if (!data) return fail("Yêu cầu đã được xử lý hoặc không tồn tại.", 409);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "toggle-webhook" && typeof body.id === "string") {
    const { error } = await db.from("webhook_endpoints").update({ is_active: Boolean(body.is_active), updated_at: new Date().toISOString() }).eq("id", body.id);
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "toggle-task" && typeof body.id === "string") {
    const { data: task, error: taskError } = await db.from("scheduled_tasks").select("id,schedule,timezone").eq("id", body.id).maybeSingle();
    if (taskError || !task) return fail("Không tìm thấy lịch tác vụ.", 404);
    const enabled = Boolean(body.is_active);
    const next_run_at = enabled ? getNextCronRun(task.schedule, task.timezone || "Asia/Ho_Chi_Minh") : null;
    if (enabled && !next_run_at) return fail("Không tính được lần chạy tiếp theo.");
    const { error } = await db.from("scheduled_tasks").update({ is_active: enabled, next_run_at, locked_at: null }).eq("id", body.id);
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "retry-webhook-delivery" && typeof body.id === "string") {
    const { error } = await db.from("webhook_deliveries").update({
      success: false, attempt_count: 0, next_attempt_at: new Date().toISOString(), locked_at: null,
      last_error: null, response_status: null, response_excerpt: null, delivered_at: null, updated_at: new Date().toISOString(),
    }).eq("id", body.id).eq("success", false);
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true });
  }
  return fail("Thao tác không được hỗ trợ.");
}
