"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock3, RefreshCw, Server } from "lucide-react";

type Health = {
  score: number;
  status: "healthy" | "degraded" | "critical";
  generated_at: string;
  checks: {
    products: { total: number; unhealthy: number; unknown: number };
    webhooks: { failed_last_24h: number };
    automation: { active_tasks: number; failed_tasks: number };
    backup: { last_created_at: string | null; age_hours: number | null; stale: boolean };
    maintenance: { active: boolean };
  };
};
const panel: React.CSSProperties = { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 14, padding: 15, display: "grid", gap: 10 };
const fmt = (v: string | null) => v ? new Date(v).toLocaleString("vi-VN") : "Chưa có bản sao lưu";

export default function SystemHealthScore() {
  const [data, setData] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/system-health", { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Không tải được System Health.");
      setData(json);
    } catch (e) { setError(e instanceof Error ? e.message : "Không tải được System Health."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const status = data?.status === "healthy" ? "Ổn định" : data?.status === "degraded" ? "Cần chú ý" : "Nguy cơ cao";
  const color = data?.status === "healthy" ? "#4ade80" : data?.status === "degraded" ? "#fbbf24" : "#f87171";

  return <div style={{ ...panel, background: "radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.16),transparent 45%),var(--panel)" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}><Server size={20} color="var(--blue)" /><div><small style={{ letterSpacing: 1.5, color: "var(--muted)", fontWeight: 800 }}>MR0C SYSTEM HEALTH</small><h3 style={{ margin: "3px 0" }}>System Health Score</h3></div></div>
      <button type="button" onClick={() => void load()} disabled={loading} style={{ border: "1px solid var(--line2)", borderRadius: 9, padding: "8px 10px", background: "var(--panel2)", color: "var(--text)", cursor: "pointer" }}><RefreshCw size={14} style={{ verticalAlign: "middle" }} /> Làm mới</button>
    </div>
    {loading && <div style={{ color: "var(--muted)", fontSize: 13 }}>Đang kiểm tra hệ thống...</div>}
    {error && <div role="alert" style={{ color: "#fca5a5", fontSize: 13 }}>{error}</div>}
    {data && <div style={{ display: "grid", gridTemplateColumns: "minmax(110px,150px) minmax(0,1fr)", gap: 16, alignItems: "center" }}>
      <div style={{ width: 116, height: 116, borderRadius: "50%", display: "grid", placeItems: "center", background: "conic-gradient(" + color + " " + (data.score * 3.6) + "deg,var(--line2) 0deg)", margin: "auto" }}>
        <div style={{ width: 94, height: 94, borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--panel)" }}><div style={{ textAlign: "center" }}><b style={{ fontSize: 29, lineHeight: 1 }}>{data.score}</b><small style={{ display: "block", color: "var(--muted)" }}>/ 100</small></div></div>
      </div>
      <div><div style={{ color, fontWeight: 800, fontSize: 15 }}>{status}</div><p style={{ margin: "5px 0", color: "var(--muted)", fontSize: 12 }}>Điểm được tính từ sức khỏe API sản phẩm, webhook, tác vụ tự động và độ mới của bản sao lưu.</p><small style={{ color: "var(--muted)" }}>Cập nhật: {new Date(data.generated_at).toLocaleString("vi-VN")}</small></div>
    </div>}
    {data && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8 }}>
      <div style={{ background: "var(--bg2)", borderRadius: 9, padding: 10 }}><Activity size={15} /><b style={{ display: "block", marginTop: 5 }}>{data.checks.products.unhealthy} lỗi · {data.checks.products.unknown} chưa kiểm tra</b><small style={{ color: "var(--muted)" }}>Sản phẩm đang bật</small></div>
      <div style={{ background: "var(--bg2)", borderRadius: 9, padding: 10 }}><AlertTriangle size={15} /><b style={{ display: "block", marginTop: 5 }}>{data.checks.webhooks.failed_last_24h}</b><small style={{ color: "var(--muted)" }}>Webhook lỗi · 24 giờ</small></div>
      <div style={{ background: "var(--bg2)", borderRadius: 9, padding: 10 }}><Clock3 size={15} /><b style={{ display: "block", marginTop: 5 }}>{data.checks.automation.failed_tasks}/{data.checks.automation.active_tasks}</b><small style={{ color: "var(--muted)" }}>Tác vụ lỗi / đang bật</small></div>
      <div style={{ background: "var(--bg2)", borderRadius: 9, padding: 10 }}><CheckCircle2 size={15} /><b style={{ display: "block", marginTop: 5 }}>{data.checks.backup.stale ? "Cần sao lưu" : "Đã cập nhật"}</b><small style={{ color: "var(--muted)" }}>{fmt(data.checks.backup.last_created_at)}</small></div>
    </div>}
    {data?.checks.maintenance.active && <div style={{ color: "#fbbf24", fontSize: 12, fontWeight: 700 }}>Chế độ bảo trì đang hoạt động — đây là trạng thái vận hành, không phải lỗi.</div>}
  </div>;
}
