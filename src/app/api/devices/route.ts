import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

// GET /api/devices?q=...&product_id=...&license_id=...
// Lists all registered devices across all licenses, joined with their
// license (key, status, device_limit) and entitled product_ids, so Admin
// can search/filter without a second round-trip per row.
export async function GET(request: NextRequest) {
  const gate = await requireAdmin("devices.view");
  if (gate.response) return gate.response;

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase();
  const productId = request.nextUrl.searchParams.get("product_id");
  const licenseId = request.nextUrl.searchParams.get("license_id");

  let query = gate.admin!.db
    .from("license_devices")
    .select(
      "*, license_keys(id, key, status, device_limit)"
    )
    .order("last_seen_at", { ascending: false });

  if (licenseId) {
    query = query.eq("license_id", licenseId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = data ?? [];
  const deviceIds = Array.from(new Set(rows.map((r) => r.device_id as string)));
  const { data: bans, error: banError } = deviceIds.length
    ? await gate.admin!.db.from("global_device_bans").select("device_id,created_at").in("device_id", deviceIds)
    : { data: [], error: null };
  if (banError) return NextResponse.json({ error: banError.message }, { status: 500 });
  const bannedAt = new Map<string, string>((bans ?? []).map((b) => [b.device_id as string, b.created_at as string] as const));
  const licenseIds = Array.from(
    new Set(rows.map((r) => r.license_id as string))
  );

  // Product entitlements per license, for the product_id filter + display.
  const productMap = new Map<string, string[]>();
  if (licenseIds.length) {
    const { data: links } = await gate.admin!.db
      .from("license_key_products")
      .select("license_id, product_id")
      .in("license_id", licenseIds);

    for (const l of links ?? []) {
      const lid = l.license_id as string;
      if (!productMap.has(lid)) productMap.set(lid, []);
      productMap.get(lid)!.push(l.product_id as string);
    }
  }

  let enriched = rows.map((r) => {
    const lk = (r as { license_keys?: unknown }).license_keys;
    const license = !lk || Array.isArray(lk)
      ? null
      : (lk as { id: string; key: string; status: string; device_limit: number });
    return {
      id: r.id,
      license_id: r.license_id,
      device_id: r.device_id,
      device_name: r.device_name,
      first_seen_at: r.first_seen_at,
      last_seen_at: r.last_seen_at,
      banned: bannedAt.has(r.device_id as string),
      revoked: bannedAt.has(r.device_id as string) || Boolean(r.revoked),
      revoked_at: bannedAt.get(r.device_id as string) ?? (r.revoked_at as string | null) ?? null,
      license_key: license?.key ?? null,
      license_status: license?.status ?? null,
      device_limit: license?.device_limit ?? null,
      product_ids: productMap.get(r.license_id as string) ?? [],
    };
  });

  const assignedProducts =
    gate.admin!.role === "subadmin" && Array.isArray((gate.admin!.profile as { assigned_product_ids?: unknown })?.assigned_product_ids)
      ? ((gate.admin!.profile as { assigned_product_ids: string[] }).assigned_product_ids)
      : [];
  if (assignedProducts.length > 0) {
    const allowedSet = new Set(assignedProducts.map((p) => p.toLowerCase()));
    enriched = enriched.filter((d) => d.product_ids.some((pid) => allowedSet.has(pid.toLowerCase())));
  }

  if (productId) {
    enriched = enriched.filter((d) => d.product_ids.includes(productId));
  }

  if (q) {
    enriched = enriched.filter(
      (d) =>
        d.device_id.toLowerCase().includes(q) ||
        (d.device_name ?? "").toLowerCase().includes(q) ||
        (d.license_key ?? "").toLowerCase().includes(q)
    );
  }

  return NextResponse.json({ devices: enriched });
}
