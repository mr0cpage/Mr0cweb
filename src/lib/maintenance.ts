import { createClient } from "@supabase/supabase-js";

export const DEFAULT_MAINTENANCE_MESSAGE = "Đang Bảo Trì , Đợi Admin...";

export type MaintenanceStatus = {
  active: boolean;
  message: string;
  scheduled: boolean;
  scope: "all" | "selected";
};

export async function getMaintenanceStatus(productId: string): Promise<MaintenanceStatus> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    // Fail closed if maintenance cannot be checked: product operations should not
    // continue while the maintenance control plane is unavailable.
    return {
      active: true,
      message: "Đang Bảo Trì , Đợi Admin...",
      scheduled: false,
      scope: "all",
    };
  }

  const db = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await db
    .from("system_maintenance")
    .select("enabled,manual_enabled,message,scope,product_ids,starts_at,ends_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    console.error("Maintenance status lookup failed:", error.message);
    return {
      active: true,
      message: DEFAULT_MAINTENANCE_MESSAGE,
      scheduled: false,
      scope: "all",
    };
  }

  if (!data) {
    return {
      active: false,
      message: DEFAULT_MAINTENANCE_MESSAGE,
      scheduled: false,
      scope: "all",
    };
  }

  const now = Date.now();
  const start = data.starts_at ? new Date(data.starts_at).getTime() : null;
  const end = data.ends_at ? new Date(data.ends_at).getTime() : null;
  const scheduled = start !== null && Number.isFinite(start) &&
    now >= start && (end === null || !Number.isFinite(end) || now < end);
  const inScope = data.scope !== "selected" ||
    (Array.isArray(data.product_ids) && data.product_ids.includes(productId));

  const legacyManual = data.manual_enabled == null && data.enabled && start === null && (end === null || now < end);
  const manualActive = data.manual_enabled === true || legacyManual;

  return {
    active: Boolean(inScope && (manualActive || scheduled)),
    message: typeof data.message === "string" && data.message.trim()
      ? data.message.trim()
      : DEFAULT_MAINTENANCE_MESSAGE,
    scheduled,
    scope: data.scope === "selected" ? "selected" : "all",
  };
}
