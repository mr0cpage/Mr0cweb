import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { DEFAULT_MAINTENANCE_MESSAGE } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

function normalizeProductIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string =>
    typeof item === "string" && /^[a-z0-9_-]{1,64}$/i.test(item)
  ).map((item) => item.toLowerCase()))];
}

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const db = gate.admin!.db;
  const [{ data: settings, error }, { data: events, error: eventsError }] = await Promise.all([
    db.from("system_maintenance").select("*").eq("id", 1).maybeSingle(),
    db.from("maintenance_events").select("id,action,details,created_at,created_by").order("created_at", { ascending: false }).limit(50),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (eventsError) return NextResponse.json({ error: eventsError.message }, { status: 500 });

  return NextResponse.json({
    settings: settings ?? {
      enabled: false,
      manual_enabled: false,
      message: DEFAULT_MAINTENANCE_MESSAGE,
      scope: "all",
      product_ids: [],
      starts_at: null,
      ends_at: null,
    },
    events: events ?? [],
  });
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const parsed: unknown = await request.json().catch(() => ({}));
  const body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {};

  const db = gate.admin!.db;
  if (body.action === "toggle_manual") {
    const manualEnabled = body.manual_enabled === true;
    const { data: current } = await db.from("system_maintenance").select("scope,product_ids").eq("id", 1).maybeSingle();
    if (manualEnabled && current?.scope === "selected" && (!Array.isArray(current.product_ids) || current.product_ids.length === 0)) {
      return NextResponse.json({ error: "Hãy chọn ít nhất một sản phẩm trước khi bật bảo trì." }, { status: 400 });
    }
    const { data, error } = await db.from("system_maintenance")
      .upsert({ id: 1, manual_enabled: manualEnabled, updated_at: new Date().toISOString(), updated_by: gate.admin!.user.id }, { onConflict: "id" })
      .select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { error: eventError } = await db.from("maintenance_events").insert({
      action: manualEnabled ? "maintenance_manual_enabled" : "maintenance_manual_disabled",
      details: { manual_enabled: manualEnabled, scope: data.scope, product_ids: data.product_ids },
      created_by: gate.admin!.user.id,
    });
    if (eventError) console.error("Could not write maintenance event:", eventError.message);
    return NextResponse.json({ settings: data });
  }

  const enabled = body.enabled === true;
  const message = typeof body.message === "string"
    ? body.message.trim().slice(0, 500) || DEFAULT_MAINTENANCE_MESSAGE
    : DEFAULT_MAINTENANCE_MESSAGE;
  const scope = body.scope === "selected" ? "selected" : "all";
  const productIds = normalizeProductIds(body.product_ids);
  const startsAt = typeof body.starts_at === "string" && body.starts_at ? new Date(body.starts_at) : null;
  const endsAt = typeof body.ends_at === "string" && body.ends_at ? new Date(body.ends_at) : null;

  if (scope === "selected" && productIds.length === 0) {
    return NextResponse.json({ error: "Hãy chọn ít nhất một sản phẩm cho phạm vi bảo trì." }, { status: 400 });
  }
  if ((startsAt && !Number.isFinite(startsAt.getTime())) || (endsAt && !Number.isFinite(endsAt.getTime()))) {
    return NextResponse.json({ error: "Thời gian bảo trì không hợp lệ." }, { status: 400 });
  }
  if (startsAt && endsAt && endsAt <= startsAt) {
    return NextResponse.json({ error: "Thời gian kết thúc phải sau thời gian bắt đầu." }, { status: 400 });
  }

  const { data: previous } = await db.from("system_maintenance").select("*").eq("id", 1).maybeSingle();
  const payload = {
    id: 1,
    enabled,
    manual_enabled: previous?.manual_enabled ?? false,
    message,
    scope,
    product_ids: scope === "selected" ? productIds : [],
    starts_at: startsAt?.toISOString() ?? null,
    ends_at: endsAt?.toISOString() ?? null,
    updated_at: new Date().toISOString(),
    updated_by: gate.admin!.user.id,
  };
  const { data, error } = await db.from("system_maintenance")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const action = previous?.enabled !== enabled
    ? (enabled ? "maintenance_enabled" : "maintenance_disabled")
    : "maintenance_settings_updated";
  const { error: eventError } = await db.from("maintenance_events").insert({
    action,
    details: {
      enabled,
      message,
      scope,
      product_ids: payload.product_ids,
      starts_at: payload.starts_at,
      ends_at: payload.ends_at,
    },
    created_by: gate.admin!.user.id,
  });
  if (eventError) console.error("Could not write maintenance event:", eventError.message);

  return NextResponse.json({ settings: data });
}
