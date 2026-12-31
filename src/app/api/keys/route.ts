
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { randomBytes } from "crypto";
import { queueWebhookEvent } from "@/lib/webhooks";
import { canAccessProductIds } from "@/lib/product-access";

export const dynamic = "force-dynamic";

function makeKey() {
  const raw = randomBytes(18).toString("hex").toUpperCase();
  return `MR0C-${raw.slice(0, 6)}-${raw.slice(6, 12)}-${raw.slice(12, 18)}`;
}

function parseDuration(body: Record<string, unknown>): {
  duration_seconds: number | null;
  is_permanent: boolean;
  error?: string;
} {
  if (body.permanent === true || body.days === "forever") {
    return { duration_seconds: null, is_permanent: true };
  }

  const days = Number(body.days ?? 0);
  const hours = Number(body.hours ?? 0);
  const minutes = Number(body.minutes ?? 0);
  const seconds = Number(body.seconds ?? 0);

  if (
    !Number.isInteger(days) ||
    days < 0 ||
    !Number.isInteger(hours) ||
    hours < 0 ||
    hours > 23 ||
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 59 ||
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > 59
  ) {
    return {
      duration_seconds: null,
      is_permanent: false,
      error: "Thời hạn không hợp lệ (ngày ≥ 0, giờ 0–23, phút/giây 0–59).",
    };
  }

  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;

  if (total <= 0) {
    return {
      duration_seconds: null,
      is_permanent: false,
      error: "Thời hạn phải lớn hơn 0, hoặc chọn Vĩnh viễn.",
    };
  }

  if (total > 86400 * 36500) {
    return {
      duration_seconds: null,
      is_permanent: false,
      error: "Thời hạn quá lớn.",
    };
  }

  return { duration_seconds: total, is_permanent: false };
}

async function enrichKeys(
  db: NonNullable<Awaited<ReturnType<typeof requireAdmin>>["admin"]>["db"],
  rows: Record<string, unknown>[]
) {
  if (!rows.length) return [];

  const ids = rows.map((r) => r.id as string);

  const { data: links } = await db
    .from("license_key_products")
    .select("license_id, product_id, products(id, product_id, name, is_active)")
    .in("license_id", ids);

  const { data: deviceCounts } = await db
    .from("license_devices")
    .select("license_id")
    .in("license_id", ids)
    .eq("revoked", false);

  const productMap = new Map<
    string,
    { product_id: string; name: string; is_active: boolean; id: string }[]
  >();

  for (const link of links ?? []) {
    const lid = link.license_id as string;
    const prod = (link as { products?: unknown }).products;

    if (!prod || Array.isArray(prod)) continue;

    const p = prod as {
      id: string;
      product_id: string;
      name: string;
      is_active: boolean;
    };

    if (!productMap.has(lid)) productMap.set(lid, []);
    productMap.get(lid)!.push(p);
  }

  const countMap = new Map<string, number>();

  for (const d of deviceCounts ?? []) {
    const lid = d.license_id as string;
    countMap.set(lid, (countMap.get(lid) ?? 0) + 1);
  }

  return rows.map((r) => {
    const id = r.id as string;
    const products = productMap.get(id) ?? [];

    return {
      ...r,
      products,
      product_ids: products.map((p) => p.product_id),
      devices_used: countMap.get(id) ?? 0,
    };
  });
}

async function assertKeyProductScope(
  db: NonNullable<Awaited<ReturnType<typeof requireAdmin>>["admin"]>["db"],
  admin: NonNullable<Awaited<ReturnType<typeof requireAdmin>>["admin"]>,
  keyId: string
) {
  if (admin.role !== "subadmin") return true;
  const { data, error } = await db.from("license_key_products").select("product_id").eq("license_id", keyId);
  if (error) throw new Error("Không thể xác minh quyền sản phẩm của Key.");
  return canAccessProductIds(admin, (data ?? []).map((row) => row.product_id as string));
}

export async function GET(request: NextRequest) {
  const gate = await requireAdmin("keys.view");

  if (gate.response) return gate.response;

  const status = request.nextUrl.searchParams.get("status");
  const productId = request.nextUrl.searchParams.get("product_id");
  const q = request.nextUrl.searchParams.get("q")?.trim().toUpperCase();
  const keyType = request.nextUrl.searchParams.get("type");

  let query = gate.admin!.db
    .from("license_keys")
    .select("*")
    .order("created_at", { ascending: false });

  if (status === "active" || status === "revoked") {
    query = query.eq("status", status);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let enriched = await enrichKeys(gate.admin!.db, data ?? []);

  enriched = enriched.filter((key) =>
    canAccessProductIds(gate.admin!, (key.product_ids as string[] | undefined) ?? [])
  );

  if (keyType === "standard" || keyType === "giveaway") {
    enriched = enriched.filter((k) => (k as Record<string, unknown>).key_type === keyType);
  }

  if (productId) {
    enriched = enriched.filter((k) =>
      (k.product_ids as string[] | undefined)?.includes(productId)
    );
  }

  if (q) {
    enriched = enriched.filter((k) =>
      String((k as Record<string, unknown>).key ?? "").toUpperCase().includes(q)
    );
  }

  return NextResponse.json({ keys: enriched });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin("keys.manage");

  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const deviceLimit = Number(body.device_limit);

  const keyType = body.key_type === "giveaway" ? "giveaway" : "standard";
  const allowedLabels = ["NORMAL", "VIP", "TEST", "BETA", "TRANSFER"];
  const keyLabel = keyType === "giveaway" ? "KEYGIVE" : (allowedLabels.includes(body.key_label) ? body.key_label : "NORMAL");
  const quantity = keyType === "giveaway" ? Number(body.quantity ?? 1) : 1;

  const productIds: string[] = Array.isArray(body.product_ids)
    ? Array.from(
        new Set(
          body.product_ids
            .map((p: unknown) =>
              typeof p === "string" ? p.trim().toLowerCase() : ""
            )
            .filter(Boolean)
        )
      )
    : [];

  if (!Number.isInteger(deviceLimit) || deviceLimit < 1 || deviceLimit > 1000) {
    return NextResponse.json(
      { error: "Giới hạn thiết bị phải từ 1 đến 1000." },
      { status: 400 }
    );
  }

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    return NextResponse.json({ error: "Số lượng Keygive phải từ 1 đến 100." }, { status: 400 });
  }

  if (!productIds.length) {
    return NextResponse.json(
      { error: "Chọn ít nhất một sản phẩm." },
      { status: 400 }
    );
  }

  if (!canAccessProductIds(gate.admin!, productIds)) {
    return NextResponse.json(
      { error: "Bạn không được giao quyền quản lý toàn bộ sản phẩm đã chọn." },
      { status: 403 }
    );
  }

  if (keyType === "giveaway" && productIds.length !== 1) {
    return NextResponse.json({ error: "Keygive chỉ được gắn với đúng một sản phẩm." }, { status: 400 });
  }

  const duration = parseDuration(body);

  if (duration.error) {
    return NextResponse.json({ error: duration.error }, { status: 400 });
  }

  const { data: products, error: prodErr } = await gate.admin!.db
    .from("products")
    .select("product_id, is_active")
    .in("product_id", productIds);

  if (prodErr) {
    return NextResponse.json({ error: prodErr.message }, { status: 500 });
  }

  const found = new Set((products ?? []).map((p) => p.product_id));

  for (const pid of productIds) {
    if (!found.has(pid)) {
      return NextResponse.json(
        { error: `Sản phẩm không tồn tại: ${pid}` },
        { status: 400 }
      );
    }
    if (!(products ?? []).find((p) => p.product_id === pid)?.is_active) {
      return NextResponse.json(
        { error: `Sản phẩm đang tắt: ${pid}` },
        { status: 400 }
      );
    }
  }

  const keyRows = Array.from({ length: quantity }, () => ({
    key: makeKey(),
    key_type: keyType,
    key_label: keyLabel,
    status: "active",
    device_limit: deviceLimit,
    duration_seconds: duration.duration_seconds,
    is_permanent: duration.is_permanent,
    activated_at: null,
    expires_at: null,
    created_by: gate.admin!.user.id,
    product:
      productIds.length > 1
        ? "both"
        : productIds[0]?.includes("website")
          ? "website"
          : "extension",
  }));

  const { data: insertedRows, error } = await gate.admin!.db
    .from("license_keys")
    .insert(keyRows)
    .select("*");

  if (error || !insertedRows?.length) {
    return NextResponse.json(
      { error: error?.message ?? "Tạo key thất bại." },
      { status: 500 }
    );
  }

  const linkRows = insertedRows.flatMap((row) =>
    productIds.map((product_id) => ({ license_id: row.id, product_id }))
  );

  const { error: linkErr } = await gate.admin!.db
    .from("license_key_products")
    .insert(linkRows);

  if (linkErr) {
    await gate.admin!.db
      .from("license_keys")
      .delete()
      .in("id", insertedRows.map((row) => row.id));
    return NextResponse.json({ error: linkErr.message }, { status: 500 });
  }

  const enriched = await enrichKeys(gate.admin!.db, insertedRows);
  for (const row of insertedRows) {
    await queueWebhookEvent(gate.admin!.db, "license.created", {
      license_id: row.id,
      status: row.status,
      product_ids: productIds,
      device_limit: row.device_limit,
      key_type: keyType,
      key_label: keyLabel,
    });
  }

  return NextResponse.json(
    keyType === "giveaway" ? { keys: enriched } : { key: enriched[0] },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin("keys.manage");

  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) {
    return NextResponse.json({ error: "ID Key không hợp lệ." }, { status: 400 });
  }
  try {
    if (!(await assertKeyProductScope(gate.admin!.db, gate.admin!, body.id))) {
      return NextResponse.json({ error: "Bạn không được giao quyền quản lý Key này." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Không thể xác minh quyền sản phẩm của Key." }, { status: 500 });
  }

  if (body.action === "set-label") {
    const labels = ["NORMAL", "VIP", "TEST", "BETA", "TRANSFER"];
    if (!body.id || !labels.includes(body.key_label)) {
      return NextResponse.json({ error: "Nhãn Key không hợp lệ." }, { status: 400 });
    }
    const { data, error } = await gate.admin!.db
      .from("license_keys")
      .update({ key_label: body.key_label })
      .eq("id", body.id)
      .eq("key_type", "standard")
      .select("*")
      .single();
    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? "Không thể đổi nhãn Key." }, { status: 400 });
    }
    return NextResponse.json({ key: data });
  }

  if (!body.id || !["active", "revoked"].includes(body.status)) {
    return NextResponse.json(
      { error: "Dữ liệu không hợp lệ." },
      { status: 400 }
    );
  }

  const { data, error } = await gate.admin!.db
    .from("license_keys")
    .update({ status: body.status })
    .eq("id", body.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const enriched = await enrichKeys(gate.admin!.db, [data]);
  await queueWebhookEvent(gate.admin!.db, body.status === "revoked" ? "license.revoked" : "license.activated", { license_id: data.id, status: data.status });

  return NextResponse.json({ key: enriched[0] });
}

export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin("keys.manage");

  if (gate.response) return gate.response;

  const id = request.nextUrl.searchParams.get("id");

  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Thiếu hoặc sai định dạng ID." }, { status: 400 });
  }

  try {
    if (!(await assertKeyProductScope(gate.admin!.db, gate.admin!, id))) {
      return NextResponse.json({ error: "Bạn không được giao quyền xóa Key này." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Không thể xác minh quyền sản phẩm của Key." }, { status: 500 });
  }

  const { data: deletedIds, error } = await gate.admin!.db
    .rpc("delete_license_keys_with_getkey_links", { p_license_ids: [id] });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await queueWebhookEvent(gate.admin!.db, "license.deleted", { license_id: id });
  return NextResponse.json({ ok: true, deleted_count: deletedIds?.length ?? 0 });
}
