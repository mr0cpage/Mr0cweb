import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/admin";

export const runtime = "nodejs";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function findWorkspace(db: any, id: string) {
  const result = await db.from("manager_workspaces").select("id")
    .eq("id", id).eq("is_archived", false).maybeSingle();
  return result.data || null;
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Chọn một ảnh.");
  if (file.size < 1 || file.size > 5 * 1024 * 1024) return fail("Ảnh phải nhỏ hơn 5 MB.");
  const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
  if (!allowed.includes(file.type)) return fail("Định dạng ảnh không được hỗ trợ.");

  const workspaceId = String(form.get("workspace_id") || "");
  if (!workspaceId) return fail("Chọn Workspace trước khi tải ảnh.");
  const db = gate.admin!.db;
  const workspace = await findWorkspace(db, workspaceId);
  if (!workspace) return fail("Workspace không tồn tại hoặc đã lưu trữ.", 404);

  const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg" } as Record<string, string>)[file.type];
  const path = gate.admin!.user.id + "/" + workspaceId + "/" + randomUUID() + "." + ext;
  const storage = db.storage.from("manager-assets");
  const bytes = Buffer.from(await file.arrayBuffer());
  const upload = await storage.upload(path, bytes, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (upload.error) return fail(upload.error.message, 500);

  const url = storage.getPublicUrl(path).data.publicUrl;
  const row = await db.from("manager_assets").insert({
    name: file.name.slice(0, 180),
    category: String(form.get("category") || "other"),
    storage_path: path, public_url: url, mime_type: file.type,
    size_bytes: file.size, created_by: gate.admin!.user.id, workspace_id: workspaceId
  }).select("*").single();
  if (row.error) {
    await storage.remove([path]);
    return fail(row.error.message, 500);
  }
  return NextResponse.json({ asset: row.data }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const id = request.nextUrl.searchParams.get("id");
  const workspaceId = request.nextUrl.searchParams.get("workspace_id");
  if (!id || !workspaceId) return fail("Thiếu ID ảnh hoặc Workspace.");
  const db = gate.admin!.db;
  const workspace = await findWorkspace(db, workspaceId);
  if (!workspace) return fail("Workspace không tồn tại hoặc đã lưu trữ.", 404);

  const row = await db.from("manager_assets").select("storage_path")
    .eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  if (row.error || !row.data) return fail("Không tìm thấy ảnh trong Workspace hiện tại.", 404);
  const remove = await db.storage.from("manager-assets").remove([row.data.storage_path]);
  if (remove.error) return fail(remove.error.message, 500);
  const deleted = await db.from("manager_assets").delete().eq("id", id).eq("workspace_id", workspaceId);
  if (deleted.error) return fail(deleted.error.message, 500);
  return NextResponse.json({ ok: true });
}
