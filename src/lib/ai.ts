import { createAuthClient, createServiceClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin";

export type AiRole = "super_owner" | "owner" | "admin" | "moderator" | "user";
export type AiActor = { userId: string; role: AiRole; db: ReturnType<typeof createServiceClient> };

export async function getAiActor(): Promise<{ actor: AiActor | null; response: Response | null }> {
  const auth = await createAuthClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user) return { actor: null, response: Response.json({ error: "Vui lòng đăng nhập." }, { status: 401 }) };

  const appRole = String(user.app_metadata?.role || "");
  if (appRole === "admin") {
    const gate = await requireAdmin();
    if (gate.response || !gate.admin || gate.admin.role !== "owner") {
      return { actor: null, response: gate.response || Response.json({ error: "Không có quyền." }, { status: 403 }) };
    }
    return { actor: { userId: user.id, role: "super_owner", db: gate.admin.db }, response: null };
  }

  if (appRole === "admin_owner" || appRole === "admin_sub") {
    const gate = await requireAdmin("chat.use");
    if (gate.response || !gate.admin) {
      return { actor: null, response: gate.response || Response.json({ error: "Không có quyền sử dụng AI." }, { status: 403 }) };
    }
    if (gate.admin.role === "manager_owner") {
      return { actor: { userId: user.id, role: "owner", db: gate.admin.db }, response: null };
    }
    const tag = String((gate.admin.profile as any)?.admin_tag || "").toLowerCase();
    const role: AiRole = tag.includes("admin") && !tag.includes("mod") ? "admin" : "moderator";
    return { actor: { userId: user.id, role, db: gate.admin.db }, response: null };
  }

  return { actor: { userId: user.id, role: "user", db: createServiceClient() }, response: null };
}

export function safeProvider(provider: any) {
  return {
    id: provider.id,
    provider_key: provider.provider_key,
    display_name: provider.display_name,
    provider_type: provider.provider_type,
    base_url: provider.base_url,
    enabled: provider.enabled,
    is_default: provider.is_default,
    health_status: provider.health_status,
    last_tested_at: provider.last_tested_at,
    last_error: provider.last_error,
    has_api_key: !!provider.secret_id,
  };
}

export async function readProviderSecret(db: ReturnType<typeof createServiceClient>, provider: any): Promise<string | null> {
  if (!provider?.secret_id) return null;
  const { data, error } = await db.rpc("ai_vault_read_secret", { p_secret_id: provider.secret_id });
  if (error) throw new Error("Không đọc được credential đã mã hóa trong Vault.");
  return typeof data === "string" ? data : null;
}

export function getProviderAuth(provider: any, secret: string | null) {
  if (secret) return secret;
  if (provider.provider_type === "vercel_ai_gateway") {
    return process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || null;
  }
  return null;
}

export function estimateCost(input: number, output: number, model: any) {
  const inRate = Number(model?.input_cost_per_1m || 0);
  const outRate = Number(model?.output_cost_per_1m || 0);
  return (input * inRate + output * outRate) / 1_000_000;
}
