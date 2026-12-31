"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Archive, BarChart3, CheckCircle2, Code2, Download, Layers3, RefreshCw, ShieldCheck, Workflow, XCircle } from "lucide-react";

type Plugin = { id: string; name: string; version: string; category: string; description: string; action: string; actionLabel: string; installed: boolean; installed_at: string | null };
const icons: Record<string, React.ComponentType<{size?:number}>> = {
  "license-analytics": BarChart3,
  "security-audit": ShieldCheck,
  "automation-suite": Workflow,
  "release-manager": Download,
  "workspace-tools": Layers3,
  "api-integrations": Code2,
  "device-control": Activity
};
const panel: React.CSSProperties = { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 15, padding: 16, display: "grid", gap: 10 };
const button: React.CSSProperties = { border: "1px solid var(--line2)", background: "var(--panel2)", color: "var(--text)", borderRadius: 9, padding: "9px 12px", fontWeight: 700, cursor: "pointer" };

export default function PluginMarketplace({ onOpen }: { onOpen: (action: string) => void }) {
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/plugins", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không tải được Plugin Marketplace.");
      setPlugins(data.plugins || []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh mục plugin.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function toggle(plugin: Plugin) {
    setBusy(plugin.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/plugins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: plugin.installed ? "uninstall" : "install", plugin_id: plugin.id })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể cập nhật plugin.");
      setNotice(plugin.installed ? "Đã gỡ " + plugin.name + "." : "Đã cài " + plugin.name + ".");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể cập nhật plugin.");
    } finally { setBusy(""); }
  }

  if (loading) return <div style={panel}>Đang tải Plugin Marketplace...</div>;
  return <section style={{ display: "grid", gap: 14 }}>
    <div style={{ ...panel, background: "radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.18),transparent 45%),var(--panel)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div><small style={{ color: "var(--blue)", letterSpacing: 2, fontWeight: 800 }}>MR0C EXTENSIONS</small><h2 style={{ margin: "5px 0" }}>Plugin Marketplace</h2><p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>Cài đặt các gói tính năng tích hợp sẵn trong MR0C. Plugin chỉ bật chức năng có trong mã nguồn đã kiểm tra; không tải hay chạy mã ngoài.</p></div>
        <button type="button" style={button} onClick={() => void load()}><RefreshCw size={14} style={{ verticalAlign: "middle" }} /> Làm mới</button>
      </div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: "var(--muted)" }}>
        <span>{plugins.length} gói trong danh mục</span><span>{plugins.filter(p => p.installed).length} đã cài</span><span>{plugins.filter(p => !p.installed).length} chưa cài</span>
      </div>
    </div>
    {(error || notice) && <div role="status" style={{ ...panel, borderColor: error ? "var(--red)" : "var(--green)" }}>{error || notice}</div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 12 }}>
      {plugins.map(plugin => {
        const Icon = icons[plugin.id] || Archive;
        return <article key={plugin.id} style={{ ...panel, alignContent: "start" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
            <div style={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 12, background: "rgba(109,140,255,.14)", color: "var(--blue)" }}><Icon size={22} /></div>
            <span style={{ fontSize: 11, color: plugin.installed ? "var(--green)" : "var(--muted)", fontWeight: 800 }}>{plugin.installed ? "ĐÃ CÀI" : "AVAILABLE"}</span>
          </div>
          <div><h3 style={{ margin: "3px 0" }}>{plugin.name}</h3><small style={{ color: "var(--muted)" }}>{plugin.category} · v{plugin.version}</small></div>
          <p style={{ color: "var(--muted)", fontSize: 13, lineHeight: 1.55, margin: 0 }}>{plugin.description}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto" }}>
            <button type="button" style={{ ...button, background: plugin.installed ? "var(--panel2)" : "var(--blue2)", color: plugin.installed ? "var(--text)" : "#fff" }} disabled={busy === plugin.id} onClick={() => void toggle(plugin)}>
              {busy === plugin.id ? "Đang xử lý..." : plugin.installed ? <><XCircle size={14} style={{ verticalAlign: "middle" }} /> Gỡ plugin</> : <><CheckCircle2 size={14} style={{ verticalAlign: "middle" }} /> Cài đặt</>}
            </button>
            {plugin.installed && <button type="button" style={button} onClick={() => onOpen(plugin.action)}>{plugin.actionLabel}</button>}
          </div>
        </article>;
      })}
    </div>
  </section>;
}
