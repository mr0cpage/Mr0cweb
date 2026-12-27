import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { audit } from "@/lib/resetKeyService";
import { TEMPLATE_KEYS } from "@/lib/resetKeyTemplates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 512 * 1024;
const BUCKET = "reset-avatars";

// Decide the real type from the file's first bytes. The browser-supplied type is ignored.
function sniff(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { mime: "image/webp", ext: "webp" };
  return null;
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin("approvals.review");
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const template = String(form?.get("template_key") || "");
  if (!(TEMPLATE_KEYS as readonly string[]).includes(template)) return NextResponse.json({ error: "Template không hợp lệ." }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "Thiếu file avatar." }, { status: 400 });
  if (file.size <= 0 || file.size > MAX_BYTES) return NextResponse.json({ error: "Avatar phải từ 1 byte đến 512 KB." }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return NextResponse.json({ error: "Chỉ chấp nhận PNG, JPG hoặc WebP thật (kiểm tra nội dung file)." }, { status: 400 });

  const path = `${template}/${Date.now()}-${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (error) return NextResponse.json({ error: "Không tải được avatar lên kho lưu trữ." }, { status: 500 });
  const { data } = db.storage.from(BUCKET).getPublicUrl(path);
  if (!data.publicUrl.startsWith("https://")) return NextResponse.json({ error: "URL avatar không hợp lệ." }, { status: 500 });

  await audit(db, gate.admin!.user.id, "reset_key.avatar_uploaded", "info", `Tải avatar cho template ${template}`, { template_key: template, mime: kind.mime, bytes: bytes.length });
  return NextResponse.json({ ok: true, url: data.publicUrl });
}
