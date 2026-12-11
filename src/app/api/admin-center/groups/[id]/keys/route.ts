import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const db = gate.admin!.db;
  const { data, error } = await db.from("license_key_group_items")
    .select("group_id,license_id,created_at,license_keys(id,key,status,expires_at,created_at)")
    .eq("group_id", id).order("created_at", { ascending: false }).limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rows: data || [] });
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.license_ids)
    ? [...new Set(body.license_ids.filter((x: unknown): x is string => typeof x === "string" && x.length <= 64))].slice(0, 500)
    : [];
  const keyValues = Array.isArray(body.license_keys)
    ? [...new Set(body.license_keys.filter((x: unknown): x is string => typeof x === "string").map((x: string) => x.trim().toUpperCase()).filter(Boolean))].slice(0, 500)
    : [];
  if (!ids.length && !keyValues.length) return NextResponse.json({ error: "Nhập ít nhất một License Key." }, { status: 400 });
  const db = gate.admin!.db;
  const { data: group, error: groupError } = await db.from("license_key_groups").select("id").eq("id", id).maybeSingle();
  if (groupError || !group) return NextResponse.json({ error: "Không tìm thấy nhóm giấy phép." }, { status: 404 });
  const { data: keys, error: keysError } = keyValues.length
    ? await db.from("license_keys").select("id").in("key", keyValues)
    : await db.from("license_keys").select("id").in("id", ids);
  if (keysError) return NextResponse.json({ error: keysError.message }, { status: 500 });
  const validIds = (keys || []).map((key) => key.id);
  if (!validIds.length) return NextResponse.json({ error: "Không tìm thấy License Key hợp lệ." }, { status: 404 });
  const { error } = await db.from("license_key_group_items").upsert(
    validIds.map((license_id) => ({ group_id: id, license_id })),
    { onConflict: "group_id,license_id", ignoreDuplicates: true }
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ added: validIds.length });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const licenseId = request.nextUrl.searchParams.get("license_id") || "";
  if (!licenseId) return NextResponse.json({ error: "Thiếu license_id." }, { status: 400 });
  const { error } = await gate.admin!.db.from("license_key_group_items").delete().eq("group_id", id).eq("license_id", licenseId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
