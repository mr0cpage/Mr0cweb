import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
const themes = ["midnight","ocean","violet","emerald","amber"] as const;
const layouts = ["comfortable","compact"] as const;
const locales = ["vi","en"] as const;
const widgets = ["quick-stats","recent-activity","notifications","support","products","shortcuts"] as const;
const modules = ["ui-studio","theme-marketplace","widget-studio","activity-center","file-vault","workflow","command-center","notification-center","analytics","support-desk","backup-center","api-center","quick-search","integration-hub","system-monitor","release-center","identity-studio","automation-center","language-center","security-center","approval-workflow","product-health","plugin-marketplace","database-explorer","multi-workspace","system-health-score"] as const;

async function gate() {
  let result = await requireAdmin("chat.use");
  if (result.response) result = await requireAdmin("news.manage");
  if (result.response) result = await requireAdmin("modders.manage");
  if (result.response) result = await requireAdmin("keys.view");
  if (result.response) result = await requireAdmin("products.view");
  if (result.response) result = await requireAdmin("support.manage");
  if (result.response) result = await requireAdmin("devices.view");
  if (result.response) result = await requireAdmin("getkey.view");
  if (result.response) result = await requireAdmin("shortlinks.view");
  return result;
}
function cleanList<T extends readonly string[]>(value: unknown, allowed: T): T[number][] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((x): x is T[number] => typeof x === "string" && (allowed as readonly string[]).includes(x)))];
}
export async function GET() {
  const g = await gate();
  if (g.response) return g.response;
  const { data, error } = await g.admin!.db.from("manager_account_preferences")
    .select("preferences,updated_at").eq("user_id",g.admin!.user.id).maybeSingle();
  if (error) return NextResponse.json({error:"Không tải được tùy chỉnh tài khoản."},{status:500});
  return NextResponse.json({preferences:data?.preferences||{},updated_at:data?.updated_at||null,role:g.admin!.role});
}
export async function PATCH(req: NextRequest) {
  const g = await gate();
  if (g.response) return g.response;
  const body = await req.json().catch(()=>null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({error:"Dữ liệu không hợp lệ."},{status:400});
  const p: Record<string,unknown> = {};
  if (typeof body.theme === "string" && (themes as readonly string[]).includes(body.theme)) p.theme=body.theme;
  if (typeof body.layout === "string" && (layouts as readonly string[]).includes(body.layout)) p.layout=body.layout;
  if (typeof body.locale === "string" && (locales as readonly string[]).includes(body.locale)) p.locale=body.locale;
  if (body.widgets !== undefined) p.widgets=cleanList(body.widgets,widgets);
  if (body.pinnedModules !== undefined) p.pinnedModules=cleanList(body.pinnedModules,modules);
  if (!Object.keys(p).length) return NextResponse.json({error:"Không có tùy chỉnh hợp lệ."},{status:400});
  const {data,error}=await g.admin!.db.from("manager_account_preferences").upsert({
    user_id:g.admin!.user.id,role:g.admin!.role,preferences:p,updated_at:new Date().toISOString()
  },{onConflict:"user_id"}).select("preferences,updated_at").single();
  if(error)return NextResponse.json({error:"Không thể lưu tùy chỉnh."},{status:500});
  return NextResponse.json({ok:true,preferences:data.preferences,updated_at:data.updated_at});
}
