"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Bot, Cpu, KeyRound, RefreshCw, Save, ShieldCheck, Sparkles, Trash2, Wifi } from "lucide-react";

type Provider = { id: string; provider_key: string; display_name: string; provider_type: string; base_url: string | null; enabled: boolean; is_default: boolean; health_status: string; last_error: string | null; has_api_key: boolean };
type Model = { id: string; provider_id: string; model_id: string; display_name: string; context_window: number; max_output_tokens: number; input_token_limit: number; output_token_limit: number; temperature: number; top_p: number; priority: number; input_cost_per_1m: number | null; output_cost_per_1m: number | null; enabled: boolean; is_default: boolean };
type Agent = { id: string; agent_key: string; name: string; description: string; system_prompt: string; allowed_roles: string[]; enabled: boolean; is_public: boolean; max_output_tokens: number; temperature: number; model_id: string | null };
type Runtime = { ai_enabled: boolean; default_provider_id: string | null; global_input_token_limit: number; global_output_token_limit: number; daily_token_limit: number; monthly_token_limit: number; daily_budget_usd: number; monthly_budget_usd: number; request_cooldown_seconds: number; max_conversation_context: number };

const initialProvider = { provider_key: "vercel-ai-gateway", display_name: "Vercel AI Gateway", provider_type: "vercel_ai_gateway", base_url: "https://ai-gateway.vercel.sh/v1", api_key: "", enabled: false, is_default: true };
const initialModel = { provider_id: "", model_id: "alibaba/qwen3-coder-next", display_name: "Qwen3 Coder Next", context_window: "256000", max_output_tokens: "8192", input_token_limit: "12000", output_token_limit: "2048", temperature: "0.4", top_p: "1", priority: "10", input_cost_per_1m: "0.5", output_cost_per_1m: "1.2", enabled: false, is_default: true };

export default function SuperOwnerAiControlCenter() {
  const [tab, setTab] = useState("providers");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [providerForm, setProviderForm] = useState(initialProvider);
  const [modelForm, setModelForm] = useState(initialModel);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ai/admin", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không tải được cấu hình.");
      setProviders(data.providers || []); setModels(data.models || []); setAgents(data.agents || []); setRuntime(data.runtime || null);
      if ((data.providers || []).length) {
        const p = data.providers.find((x: Provider) => x.provider_key === "vercel-ai-gateway") || data.providers[0];
        setProviderForm({ provider_key: p.provider_key, display_name: p.display_name, provider_type: p.provider_type, base_url: p.base_url || "", api_key: "", enabled: p.enabled, is_default: p.is_default });
      }
      if ((data.providers || []).length) {
        setModelForm(v => v.provider_id ? v : ({ ...v, provider_id: data.providers[0].id }));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi tải cấu hình."); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function send(payload: Record<string, unknown>) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/ai/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thao tác thất bại.");
      setNotice("Đã lưu thay đổi.");
      await refresh();
      return data;
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi thao tác."); return null; }
    finally { setBusy(false); }
  }

  async function saveProvider(e: React.FormEvent) {
    e.preventDefault();
    await send({ action: "provider_save", ...providerForm });
    setProviderForm(v => ({ ...v, api_key: "" }));
  }
  async function testProvider(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/ai/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "provider_test", id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Provider test thất bại.");
      setNotice("Kết nối thành công · " + data.model);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Provider test thất bại."); await refresh(); }
    finally { setBusy(false); }
  }
  async function saveModel(e: React.FormEvent) {
    e.preventDefault();
    const payload = { ...modelForm, context_window: Number(modelForm.context_window), max_output_tokens: Number(modelForm.max_output_tokens), input_token_limit: Number(modelForm.input_token_limit), output_token_limit: Number(modelForm.output_token_limit), temperature: Number(modelForm.temperature), top_p: Number(modelForm.top_p), priority: Number(modelForm.priority), input_cost_per_1m: modelForm.input_cost_per_1m, output_cost_per_1m: modelForm.output_cost_per_1m };
    await send({ action: "model_save", ...payload });
  }
  async function saveAgent(agent: Agent) {
    await send({ action: "agent_save", ...agent });
    setEditingAgent(null);
  }
  async function saveRuntime(e: React.FormEvent) {
    e.preventDefault();
    if (!runtime) return;
    await send({ action: "runtime_save", ...runtime });
  }

  const tabs = [{ id: "providers", label: "Providers", icon: Wifi }, { id: "models", label: "Models", icon: Cpu }, { id: "agents", label: "AI Agents", icon: Bot }, { id: "limits", label: "Limits & Budget", icon: ShieldCheck }];
  return <main style={{ maxWidth: 1180, margin: "0 auto", padding: "24px 16px 48px", color: "var(--text, #e8edf7)", display: "grid", gap: 18 }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
      <div><p className="eyebrow">MR0C · SUPER OWNER CONTROL</p><h1 style={{ margin: "4px 0", fontSize: 28 }}>MR0C AI Control Center</h1><p className="muted" style={{ margin: 0 }}>Quản lý Provider, Model, Agent, token và ngân sách runtime.</p></div>
      <button className="plain" type="button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15}/> Làm mới</button>
    </header>
    <div style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 14, background: "var(--panel)" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="badge active"><ShieldCheck size={13}/> CHỦ SERVER</span>
        <span className="muted" style={{ fontSize: 13 }}>API cấu hình được bảo vệ bằng xác thực Server Owner + phiên SSH hợp lệ ở backend.</span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: runtime?.ai_enabled ? "#39c98a" : "#e3a44b" }}>{runtime?.ai_enabled ? "AI đang bật" : "AI đang tắt"}</span>
      </div>
    </div>
    {error && <div className="alert error" role="alert">{error}</div>}
    {notice && <div className="alert success" role="status">{notice}</div>}
    <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {tabs.map(item => { const Icon = item.icon; return <button key={item.id} type="button" className={tab === item.id ? "primary" : "plain"} onClick={() => setTab(item.id)}><Icon size={15}/> {item.label}</button>; })}
    </nav>

    {tab === "providers" && <section style={{ display: "grid", gap: 14 }}>
      <form onSubmit={saveProvider} style={{ display: "grid", gap: 10, padding: 16, border: "1px solid var(--line)", borderRadius: 14, background: "var(--panel)" }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Provider Configuration</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
          <label>Provider Key<input required value={providerForm.provider_key} onChange={e => setProviderForm(v => ({ ...v, provider_key: e.target.value }))}/></label>
          <label>Tên hiển thị<input required value={providerForm.display_name} onChange={e => setProviderForm(v => ({ ...v, display_name: e.target.value }))}/></label>
          <label>Provider Type<select value={providerForm.provider_type} onChange={e => setProviderForm(v => ({ ...v, provider_type: e.target.value }))}>{["vercel_ai_gateway","openai","gemini","anthropic","openai_compatible","custom","local"].map(x => <option key={x} value={x}>{x}</option>)}</select></label>
          <label>API Endpoint<input value={providerForm.base_url} onChange={e => setProviderForm(v => ({ ...v, base_url: e.target.value }))} placeholder="https://..."/></label>
        </div>
        <label>API Key / Credential <input type="password" autoComplete="new-password" value={providerForm.api_key} onChange={e => setProviderForm(v => ({ ...v, api_key: e.target.value }))} placeholder="Để trống nếu không thay đổi credential"/></label>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={providerForm.enabled} onChange={e => setProviderForm(v => ({ ...v, enabled: e.target.checked }))}/> Bật Provider</label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={providerForm.is_default} onChange={e => setProviderForm(v => ({ ...v, is_default: e.target.checked }))}/> Provider mặc định</label>
        </div>
        <div><button className="primary" disabled={busy}><Save size={15}/> Lưu Provider</button></div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>API Key được lưu trong Supabase Vault. Giá trị đầy đủ không bao giờ được trả về giao diện.</p>
      </form>
      <div style={{ display: "grid", gap: 10 }}>
        {providers.map(p => <article key={p.id} style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 12, background: "var(--panel)", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 220px" }}><b>{p.display_name}</b><div className="muted" style={{ fontSize: 12 }}>{p.provider_key} · {p.provider_type}</div><div className="muted" style={{ fontSize: 12 }}>{p.base_url || "Chưa có endpoint"} · {p.has_api_key ? "Credential đã lưu" : "Chưa có API Key"}</div></div>
          <span className={"badge " + (p.enabled ? "active" : "pending")}>{p.enabled ? "Enabled" : "Disabled"}</span>
          <span className="muted" style={{ fontSize: 12 }}>Health: {p.health_status}</span>
          {p.is_default && <span className="badge product">Default</span>}
          <button className="plain" type="button" disabled={busy} onClick={() => { setProviderForm({ provider_key: p.provider_key, display_name: p.display_name, provider_type: p.provider_type, base_url: p.base_url || "", api_key: "", enabled: p.enabled, is_default: p.is_default }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Sửa</button>
          <button className="plain" type="button" disabled={busy} onClick={() => void testProvider(p.id)}><Activity size={14}/> Test</button>
        </article>)}
      </div>
    </section>}

    {tab === "models" && <section style={{ display: "grid", gap: 14 }}>
      <form onSubmit={saveModel} style={{ display: "grid", gap: 10, padding: 16, border: "1px solid var(--line)", borderRadius: 14, background: "var(--panel)" }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Model Manager</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
          <label>Provider<select required value={modelForm.provider_id} onChange={e => setModelForm(v => ({ ...v, provider_id: e.target.value }))}>{providers.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
          <label>Model ID<input required value={modelForm.model_id} onChange={e => setModelForm(v => ({ ...v, model_id: e.target.value }))}/></label>
          <label>Display Name<input required value={modelForm.display_name} onChange={e => setModelForm(v => ({ ...v, display_name: e.target.value }))}/></label>
          <label>Context Window<input type="number" value={modelForm.context_window} onChange={e => setModelForm(v => ({ ...v, context_window: e.target.value }))}/></label>
          <label>Max Output Tokens<input type="number" value={modelForm.max_output_tokens} onChange={e => setModelForm(v => ({ ...v, max_output_tokens: e.target.value }))}/></label>
          <label>Input Token Limit<input type="number" value={modelForm.input_token_limit} onChange={e => setModelForm(v => ({ ...v, input_token_limit: e.target.value }))}/></label>
          <label>Output Token Limit<input type="number" value={modelForm.output_token_limit} onChange={e => setModelForm(v => ({ ...v, output_token_limit: e.target.value }))}/></label>
          <label>Temperature<input type="number" step="0.01" min="0" max="2" value={modelForm.temperature} onChange={e => setModelForm(v => ({ ...v, temperature: e.target.value }))}/></label>
          <label>Priority<input type="number" value={modelForm.priority} onChange={e => setModelForm(v => ({ ...v, priority: e.target.value }))}/></label>
          <label>Input USD / 1M tokens<input type="number" step="0.0001" value={modelForm.input_cost_per_1m} onChange={e => setModelForm(v => ({ ...v, input_cost_per_1m: e.target.value }))}/></label>
          <label>Output USD / 1M tokens<input type="number" step="0.0001" value={modelForm.output_cost_per_1m} onChange={e => setModelForm(v => ({ ...v, output_cost_per_1m: e.target.value }))}/></label>
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={modelForm.enabled} onChange={e => setModelForm(v => ({ ...v, enabled: e.target.checked }))}/> Bật Model</label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={modelForm.is_default} onChange={e => setModelForm(v => ({ ...v, is_default: e.target.checked }))}/> Model mặc định</label>
        </div>
        <div><button className="primary" disabled={busy || !providers.length}><Save size={15}/> Lưu Model</button></div>
      </form>
      {models.map(m => <article key={m.id} style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 12, background: "var(--panel)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 220px" }}><b>{m.display_name}</b><div className="muted" style={{ fontSize: 12 }}>{m.model_id} · Context {m.context_window.toLocaleString()}</div></div>
        <span className={"badge " + (m.enabled ? "active" : "pending")}>{m.enabled ? "Enabled" : "Disabled"}</span>
        {m.is_default && <span className="badge product">Default</span>}
        <button className="plain" type="button" onClick={() => setModelForm({ provider_id: m.provider_id, model_id: m.model_id, display_name: m.display_name, context_window: String(m.context_window), max_output_tokens: String(m.max_output_tokens), input_token_limit: String(m.input_token_limit), output_token_limit: String(m.output_token_limit), temperature: String(m.temperature), top_p: String(m.top_p), priority: String(m.priority), input_cost_per_1m: String(m.input_cost_per_1m ?? ""), output_cost_per_1m: String(m.output_cost_per_1m ?? ""), enabled: m.enabled, is_default: m.is_default })}>Sửa</button>
      </article>)}
    </section>}

    {tab === "agents" && <section style={{ display: "grid", gap: 10 }}>
      {agents.map(agent => <article key={agent.id} style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 12, background: "var(--panel)", display: "grid", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 220px" }}><b>{agent.name}</b><div className="muted" style={{ fontSize: 12 }}>{agent.agent_key} · {agent.description}</div><div className="muted" style={{ fontSize: 12 }}>Roles: {agent.allowed_roles.join(", ")}</div></div>
          <span className={"badge " + (agent.enabled ? "active" : "pending")}>{agent.enabled ? "Enabled" : "Disabled"}</span>
          <button className="plain" type="button" onClick={() => setEditingAgent({ ...agent, enabled: !agent.enabled })}>{agent.enabled ? "Tắt Agent" : "Bật Agent"}</button>
          <button className="plain" type="button" onClick={() => setEditingAgent(agent)}>Cấu hình</button>
        </div>
        {editingAgent?.id === agent.id && <div style={{ display: "grid", gap: 8 }}>
          <label>Tên Agent<input value={editingAgent.name} onChange={e => setEditingAgent(v => v ? ({ ...v, name: e.target.value }) : v)}/></label>
          <label>Mô tả<input value={editingAgent.description} onChange={e => setEditingAgent(v => v ? ({ ...v, description: e.target.value }) : v)}/></label>
          <label>System Prompt<textarea rows={7} value={editingAgent.system_prompt} onChange={e => setEditingAgent(v => v ? ({ ...v, system_prompt: e.target.value }) : v)}/></label>
          <label>Max Output Tokens<input type="number" value={editingAgent.max_output_tokens} onChange={e => setEditingAgent(v => v ? ({ ...v, max_output_tokens: Number(e.target.value) }) : v)}/></label>
          <label>Temperature<input type="number" step="0.05" min="0" max="2" value={editingAgent.temperature} onChange={e => setEditingAgent(v => v ? ({ ...v, temperature: Number(e.target.value) }) : v)}/></label>
          <label>Roles (phân cách dấu phẩy)<input value={editingAgent.allowed_roles.join(",")} onChange={e => setEditingAgent(v => v ? ({ ...v, allowed_roles: e.target.value.split(",").map(x => x.trim()).filter(Boolean) }) : v)}/></label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={editingAgent.enabled} onChange={e => setEditingAgent(v => v ? ({ ...v, enabled: e.target.checked }) : v)}/> Agent Enabled</label>
          <div style={{ display: "flex", gap: 8 }}><button className="primary" type="button" onClick={() => void saveAgent(editingAgent)} disabled={busy}><Save size={14}/> Lưu Agent</button><button className="plain" type="button" onClick={() => setEditingAgent(null)}>Hủy</button></div>
        </div>}
      </article>)}
    </section>}

    {tab === "limits" && runtime && <form onSubmit={saveRuntime} style={{ display: "grid", gap: 12, padding: 16, border: "1px solid var(--line)", borderRadius: 14, background: "var(--panel)" }}>
      <h2 style={{ margin: 0, fontSize: 18 }}>Global AI Runtime</h2>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={runtime.ai_enabled} onChange={e => setRuntime(v => v ? ({ ...v, ai_enabled: e.target.checked }) : v)}/> Kích hoạt MR0C AI toàn hệ thống</label>
      <label>Default Provider<select value={runtime.default_provider_id || ""} onChange={e => setRuntime(v => v ? ({ ...v, default_provider_id: e.target.value || null }) : v)}><option value="">Tự chọn Model mặc định</option>{providers.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10 }}>
        {([
          ["global_input_token_limit","Global Input Token Limit"],["global_output_token_limit","Global Output Token Limit"],["daily_token_limit","Daily Token Limit (0 = unlimited)"],["monthly_token_limit","Monthly Token Limit (0 = unlimited)"],["daily_budget_usd","Daily Budget USD (0 = unlimited)"],["monthly_budget_usd","Monthly Budget USD (0 = unlimited)"],["request_cooldown_seconds","Request Cooldown (seconds)"],["max_conversation_context","Max Context Messages"]
        ] as const).map(([key,label]) => <label key={key}>{label}<input type="number" min="0" value={String(runtime[key])} onChange={e => setRuntime(v => v ? ({ ...v, [key]: Number(e.target.value) }) : v)}/></label>)}
      </div>
      <div><button className="primary" disabled={busy}><Save size={15}/> Lưu cấu hình</button></div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>Quota và ngân sách được kiểm tra tại backend trước khi gửi request. Chi phí hiển thị là ước tính theo đơn giá model do CHỦ SERVER nhập.</p>
    </form>}
    <footer className="muted" style={{ fontSize: 12 }}>MR0C AI · Runtime settings · Credential Vault · Server-side authorization</footer>
  </main>;
}
