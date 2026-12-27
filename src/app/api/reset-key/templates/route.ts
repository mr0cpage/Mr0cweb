import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { adminRecipients, audit, loadTemplate, sendTemplatedMail } from "@/lib/resetKeyService";
import { DEFAULT_TEMPLATES, SAMPLE_VARS, TEMPLATE_KEYS, validateTemplateInput, type TemplateKey } from "@/lib/resetKeyTemplates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isKey = (v: unknown): v is TemplateKey => typeof v === "string" && (TEMPLATE_KEYS as readonly string[]).includes(v);

// GET: each template merged with defaults. Server Owner only.
export async function GET() {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const { data } = await gate.admin!.db.from("reset_email_templates").select("template_key,config,updated_at");
  const saved = new Map((data ?? []).map((r) => [r.template_key as string, r]));
  const templates = await Promise.all(TEMPLATE_KEYS.map(async (key) => ({
    key,
    config: await loadTemplate(gate.admin!.db, key),
    defaults: DEFAULT_TEMPLATES[key],
    customized: saved.has(key),
    updated_at: saved.get(key)?.updated_at ?? null,
  })));
  return NextResponse.json({ templates });
}

// PUT: save one template after server-side validation. POST action=test: send a sample to recipients.
export async function PUT(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  if (!isKey(body.template_key)) return NextResponse.json({ error: "Template không hợp lệ." }, { status: 400 });
  const { config, error } = validateTemplateInput(body.template_key, body.config);
  if (error || !config) return NextResponse.json({ error }, { status: 400 });
  const now = new Date().toISOString();
  const { error: dbError } = await gate.admin!.db.from("reset_email_templates").upsert({
    template_key: body.template_key, config, updated_at: now, updated_by: gate.admin!.user.id,
  });
  if (dbError) return NextResponse.json({ error: "Không lưu được template." }, { status: 500 });
  await audit(gate.admin!.db, gate.admin!.user.id, "reset_key.template_saved", "info", `Cập nhật email template: ${body.template_key}`, { template_key: body.template_key });
  return NextResponse.json({ ok: true, updated_at: now });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  if (body.action !== "test" || !isKey(body.template_key)) return NextResponse.json({ error: "Thao tác không được hỗ trợ." }, { status: 400 });
  const db = gate.admin!.db;
  // Test sends go to the admin list for the admin template, otherwise only to the reviewer's own address.
  const recipients = body.template_key === "admin"
    ? await adminRecipients(db)
    : (gate.admin!.user.email ? [gate.admin!.user.email] : []);
  if (!recipients.length) return NextResponse.json({ error: "Không có địa chỉ nhận để gửi thử." }, { status: 400 });
  const results: { recipient: string; status: string }[] = [];
  for (const to of recipients) {
    results.push({ recipient: to, status: await sendTemplatedMail(db, { to, template: body.template_key, vars: { ...SAMPLE_VARS }, requestRowId: null }) });
  }
  return NextResponse.json({ ok: results.every((r) => r.status === "sent"), results });
}
