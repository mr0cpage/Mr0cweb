import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
async function readBody(request: NextRequest): Promise<Record<string, any>> {
  const value = await request.json().catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

async function resolveWorkspace(db: any, requestedId?: string | null) {
  let query = db.from("manager_workspaces")
    .select("id,name,slug,description,is_default,is_archived")
    .eq("is_archived", false);
  query = requestedId ? query.eq("id", requestedId) : query.eq("is_default", true);
  const result = await query.maybeSingle();
  return result.error || !result.data ? null : result.data;
}

function slugify(value: string) {
  const base = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return (base.length >= 2 ? base : "workspace") + "-" + randomBytes(3).toString("hex");
}

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const resource = request.nextUrl.searchParams.get("resource") || "boards";

  if (resource === "workspaces") {
    const result = await db.from("manager_workspaces")
      .select("id,name,slug,description,is_default,created_at,updated_at")
      .eq("is_archived", false).order("is_default", { ascending: false }).order("created_at", { ascending: true });
    if (result.error) return fail("Không tải được danh sách Workspace.", 500);
    return NextResponse.json({ rows: result.data || [] });
  }

  const workspace = await resolveWorkspace(db, request.nextUrl.searchParams.get("workspace_id"));
  if (!workspace) return fail("Workspace không tồn tại hoặc đã lưu trữ.", 404);
  const map: Record<string, string> = {
    boards: "kanban_boards", announcements: "manager_announcements",
    checklists: "checklist_lists", templates: "checklist_templates", assets: "manager_assets"
  };
  if (!map[resource]) return fail("Mục không hợp lệ.");
  const select = resource === "boards" ? "*,kanban_columns(*,kanban_cards(*))"
    : resource === "checklists" ? "*,checklist_items(*)" : "*";
  const result = await db.from(map[resource]).select(select)
    .eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(500);
  if (result.error) return fail("Không tải được dữ liệu Workspace.", 500);
  return NextResponse.json({ rows: result.data || [], workspace });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const userId = gate.admin!.user.id;
  const body = await readBody(request);
  const action = str(body.action, 50);

  if (action === "create-workspace") {
    const name = str(body.name, 80);
    if (name.length < 2) return fail("Tên Workspace phải có ít nhất 2 ký tự.");
    const result = await db.from("manager_workspaces").insert({
      name, slug: slugify(name), description: str(body.description, 500), created_by: userId
    }).select("id,name,slug,description,is_default,created_at,updated_at").single();
    if (result.error) return fail("Không thể tạo Workspace mới.", 500);
    return NextResponse.json({ workspace: result.data }, { status: 201 });
  }

  const workspace = await resolveWorkspace(db, str(body.workspace_id, 80));
  if (!workspace) return fail("Workspace không tồn tại hoặc đã lưu trữ.", 404);

  if (action === "create-board") {
    const name = str(body.name, 100);
    if (!name) return fail("Nhập tên bảng.");
    const result = await db.from("kanban_boards").insert({
      name, description: str(body.description, 1000), created_by: userId, workspace_id: workspace.id
    }).select("*").single();
    if (result.error) return fail(result.error.message, 500);
    const columns = await db.from("kanban_columns").insert(
      ["Cần làm", "Đang làm", "Đang chờ", "Hoàn thành"].map((columnName, position) => ({
        board_id: result.data.id, name: columnName, position
      }))
    );
    if (columns.error) {
      await db.from("kanban_boards").delete().eq("id", result.data.id).eq("workspace_id", workspace.id);
      return fail(columns.error.message, 500);
    }
    return NextResponse.json({ board: result.data }, { status: 201 });
  }

  if (action === "create-card") {
    const boardId = str(body.board_id, 80), columnId = str(body.column_id, 80), title = str(body.title, 180);
    if (!boardId || !columnId || !title) return fail("Thiếu bảng, cột hoặc tiêu đề.");
    const board = await db.from("kanban_boards").select("id")
      .eq("id", boardId).eq("workspace_id", workspace.id).maybeSingle();
    if (!board.data) return fail("Không tìm thấy bảng trong Workspace hiện tại.", 404);
    const column = await db.from("kanban_columns").select("id")
      .eq("id", columnId).eq("board_id", boardId).maybeSingle();
    if (!column.data) return fail("Cột không thuộc bảng.");
    const result = await db.from("kanban_cards").insert({
      board_id: boardId, column_id: columnId, title, description: str(body.description, 4000),
      priority: ["low", "normal", "high", "urgent"].includes(body.priority) ? body.priority : "normal",
      due_at: body.due_at || null, created_by: userId
    }).select("*").single();
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ card: result.data }, { status: 201 });
  }

  if (action === "create-announcement") {
    const title = str(body.title, 160), content = str(body.content, 12000);
    if (!title || !content) return fail("Nhập tiêu đề và nội dung.");
    const result = await db.from("manager_announcements").insert({
      title, content, image_url: body.image_url || null,
      product_ids: Array.isArray(body.product_ids) ? body.product_ids.slice(0, 50) : [],
      kind: ["info", "update", "event"].includes(body.kind) ? body.kind : "info",
      status: ["draft", "published", "archived"].includes(body.status) ? body.status : "draft",
      starts_at: body.starts_at || null, ends_at: body.ends_at || null,
      created_by: userId, workspace_id: workspace.id
    }).select("*").single();
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ announcement: result.data }, { status: 201 });
  }

  if (action === "create-checklist") {
    const title = str(body.title, 160);
    if (!title) return fail("Nhập tên checklist.");
    const result = await db.from("checklist_lists").insert({
      title, description: str(body.description, 2000), due_at: body.due_at || null,
      created_by: userId, workspace_id: workspace.id
    }).select("*").single();
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ checklist: result.data }, { status: 201 });
  }

  if (action === "create-checklist-item") {
    const listId = str(body.list_id, 80), title = str(body.title, 300);
    if (!listId || !title) return fail("Nhập nội dung mục.");
    const list = await db.from("checklist_lists").select("id")
      .eq("id", listId).eq("workspace_id", workspace.id).maybeSingle();
    if (!list.data) return fail("Không tìm thấy checklist trong Workspace hiện tại.", 404);
    const result = await db.from("checklist_items").insert({ list_id: listId, title }).select("*").single();
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ item: result.data }, { status: 201 });
  }

  if (action === "save-template") {
    const title = str(body.title, 160);
    const items = Array.isArray(body.items) ? body.items.slice(0, 100).map((item: unknown) => str(item, 300)).filter(Boolean) : [];
    if (!title || !items.length) return fail("Mẫu cần tên và ít nhất một mục.");
    const result = await db.from("checklist_templates").insert({
      title, items, created_by: userId, workspace_id: workspace.id
    }).select("*").single();
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ template: result.data }, { status: 201 });
  }

  return fail("Thao tác không hợp lệ.");
}

export async function PATCH(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const body = await readBody(request);
  const action = str(body.action, 50);
  const id = str(body.id, 80);

  if (action === "rename-workspace" || action === "archive-workspace") {
    if (!id) return fail("Thiếu Workspace ID.");
    const workspace = await db.from("manager_workspaces").select("id,is_default")
      .eq("id", id).eq("is_archived", false).maybeSingle();
    if (!workspace.data) return fail("Không tìm thấy Workspace.", 404);
    if (workspace.data.is_default) return fail("Không thể đổi tên hoặc lưu trữ Workspace mặc định.");
    if (action === "rename-workspace") {
      const name = str(body.name, 80);
      if (name.length < 2) return fail("Tên Workspace phải có ít nhất 2 ký tự.");
      const result = await db.from("manager_workspaces").update({
        name, description: str(body.description, 500), updated_at: new Date().toISOString()
      }).eq("id", id);
      if (result.error) return fail("Không thể đổi tên Workspace.", 500);
    } else {
      const result = await db.from("manager_workspaces").update({
        is_archived: true, updated_at: new Date().toISOString()
      }).eq("id", id);
      if (result.error) return fail("Không thể lưu trữ Workspace.", 500);
    }
    return NextResponse.json({ ok: true });
  }

  const workspace = await resolveWorkspace(db, str(body.workspace_id, 80));
  if (!workspace) return fail("Workspace không tồn tại hoặc đã lưu trữ.", 404);
  if (!id) return fail("Thiếu ID.");

  if (action === "move-card") {
    const card = await db.from("kanban_cards").select("board_id").eq("id", id).maybeSingle();
    if (!card.data) return fail("Không tìm thấy thẻ.", 404);
    const board = await db.from("kanban_boards").select("id")
      .eq("id", card.data.board_id).eq("workspace_id", workspace.id).maybeSingle();
    if (!board.data) return fail("Thẻ không thuộc Workspace hiện tại.", 404);
    const column = await db.from("kanban_columns").select("id")
      .eq("id", body.column_id).eq("board_id", card.data.board_id).maybeSingle();
    if (!column.data) return fail("Cột không hợp lệ.");
    const result = await db.from("kanban_cards").update({
      column_id: column.data.id, position: Number(body.position) || 0, updated_at: new Date().toISOString()
    }).eq("id", id);
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ ok: true });
  }

  if (action === "toggle-item") {
    const item = await db.from("checklist_items").select("list_id").eq("id", id).maybeSingle();
    if (!item.data) return fail("Không tìm thấy mục checklist.", 404);
    const list = await db.from("checklist_lists").select("id")
      .eq("id", item.data.list_id).eq("workspace_id", workspace.id).maybeSingle();
    if (!list.data) return fail("Mục checklist không thuộc Workspace hiện tại.", 404);
    const result = await db.from("checklist_items").update({
      is_done: !!body.is_done, completed_at: body.is_done ? new Date().toISOString() : null
    }).eq("id", id);
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ ok: true });
  }

  if (action === "update-announcement") {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const key of ["title", "content", "image_url", "product_ids", "kind", "status", "starts_at", "ends_at"])
      if (body[key] !== undefined) patch[key] = body[key];
    const result = await db.from("manager_announcements").update(patch)
      .eq("id", id).eq("workspace_id", workspace.id);
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ ok: true });
  }

  if (action === "update-asset") {
    const patch: Record<string, unknown> = {};
    for (const key of ["name", "description", "category"]) if (body[key] !== undefined) patch[key] = body[key];
    const result = await db.from("manager_assets").update(patch)
      .eq("id", id).eq("workspace_id", workspace.id);
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ ok: true });
  }

  return fail("Thao tác cập nhật không hợp lệ.");
}

export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const db = gate.admin!.db;
  const id = str(request.nextUrl.searchParams.get("id"), 80);
  const resource = request.nextUrl.searchParams.get("resource") || "";
  if (!id) return fail("Thiếu ID.");

  if (resource === "workspace") {
    const workspace = await db.from("manager_workspaces").select("id,is_default")
      .eq("id", id).eq("is_archived", false).maybeSingle();
    if (!workspace.data) return fail("Không tìm thấy Workspace.", 404);
    if (workspace.data.is_default) return fail("Không thể lưu trữ Workspace mặc định.");
    const result = await db.from("manager_workspaces").update({
      is_archived: true, updated_at: new Date().toISOString()
    }).eq("id", id);
    if (result.error) return fail("Không thể lưu trữ Workspace.", 500);
    return NextResponse.json({ ok: true });
  }

  const workspace = await resolveWorkspace(db, request.nextUrl.searchParams.get("workspace_id"));
  if (!workspace) return fail("Workspace không tồn tại hoặc đã lưu trữ.", 404);

  if (resource === "card") {
    const card = await db.from("kanban_cards").select("board_id").eq("id", id).maybeSingle();
    if (!card.data) return fail("Không tìm thấy thẻ.", 404);
    const board = await db.from("kanban_boards").select("id")
      .eq("id", card.data.board_id).eq("workspace_id", workspace.id).maybeSingle();
    if (!board.data) return fail("Thẻ không thuộc Workspace hiện tại.", 404);
    const result = await db.from("kanban_cards").delete().eq("id", id);
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ ok: true });
  }

  if (resource === "item") {
    const item = await db.from("checklist_items").select("list_id").eq("id", id).maybeSingle();
    if (!item.data) return fail("Không tìm thấy mục checklist.", 404);
    const list = await db.from("checklist_lists").select("id")
      .eq("id", item.data.list_id).eq("workspace_id", workspace.id).maybeSingle();
    if (!list.data) return fail("Mục checklist không thuộc Workspace hiện tại.", 404);
    const result = await db.from("checklist_items").delete().eq("id", id);
    if (result.error) return fail(result.error.message, 500);
    return NextResponse.json({ ok: true });
  }

  const map: Record<string, string> = {
    board: "kanban_boards", announcement: "manager_announcements",
    checklist: "checklist_lists", template: "checklist_templates"
  };
  const table = map[resource];
  if (!table) return fail("Loại dữ liệu không hợp lệ.");
  const result = await db.from(table).delete().eq("id", id).eq("workspace_id", workspace.id);
  if (result.error) return fail(result.error.message, 500);
  return NextResponse.json({ ok: true });
}
