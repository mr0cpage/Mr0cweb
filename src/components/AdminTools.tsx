"use client";

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import type { Product } from "@/lib/types";

type Props = { products: Product[]; activeTab?: string; onTabChange?: (tab: string) => void; hideNavigation?: boolean };
type Row = { id: string; title?: string; message?: string; kind?: string; read_at?: string | null; created_at: string; summary?: string; action?: string; entity_type?: string; label?: string; restored_at?: string | null };
const panel: CSSProperties = { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, display: "grid", gap: 12 };
const field: CSSProperties = { display: "grid", gap: 6, color: "var(--text2)", fontSize: 12 };
const input: CSSProperties = { background: "var(--bg2)", border: "1px solid var(--line2)", borderRadius: 8, color: "var(--text)", padding: "10px 12px", width: "100%" };
const button: CSSProperties = { border: 0, borderRadius: 8, padding: "10px 14px", color: "white", background: "var(--blue2)", fontWeight: 700, cursor: "pointer" };
const toLocalInput = (value: string | null | undefined) => { if (!value) return ""; const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

export default function AdminTools({ products, activeTab, onTabChange, hideNavigation = false }: Props) {
  const [maintenance, setMaintenance] = useState<any>({ enabled: false, manual_enabled: false, message: "Đang Bảo Trì , Đợi Admin...", scope: "all", product_ids: [], starts_at: "", ends_at: "" });
  const [events, setEvents] = useState<Row[]>([]);
  const [activity, setActivity] = useState<Row[]>([]);
  const [notifications, setNotifications] = useState<Row[]>([]);
  const [backups, setBackups] = useState<Row[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [expiring, setExpiring] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any>({ keys: [], products: [], devices: [] });
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("info");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [theme, setTheme] = useState("dark");
  const [widgets, setWidgets] = useState<string[]>(["stats", "recent_activity", "notifications", "analytics"]);
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [productFields, setProductFields] = useState<Record<string, { name: string; description: string; version: string }>>({});
  const [localTab, setLocalTab] = useState("maintenance");
  const tab = activeTab ?? localTab;
  const changeTab = onTabChange ?? setLocalTab;

  const request = useCallback(async (url: string, init?: RequestInit) => {
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Yêu cầu thất bại.");
    return data;
  }, []);

  const load = useCallback(async () => {
    try {
      const [m, a, n, b, stats, h, pref, exp] = await Promise.all([
        request("/api/maintenance"), request("/api/admin-tools?view=activity"),
        request("/api/admin-tools?view=notifications"), request("/api/admin-tools?view=backups"),
        request("/api/admin-tools?view=metrics"), request("/api/admin-tools?view=getkey-history"), request("/api/admin-tools?view=preferences"), request("/api/admin-tools?view=expiring"),
      ]);
      setMaintenance({ ...m.settings, starts_at: toLocalInput(m.settings.starts_at), ends_at: toLocalInput(m.settings.ends_at) });
      setEvents(m.events || []); setActivity(a.rows || []); setNotifications(n.rows || []); setBackups(b.rows || []); setMetrics(stats); setHistory(h.rows || []); setExpiring(exp.rows || []);
      if (pref.preferences) { setTheme(pref.preferences.theme || "dark"); setWidgets(pref.preferences.layout?.widgets || ["stats", "recent_activity", "notifications", "analytics"]); }
      setLimits((current) => Object.keys(current).length ? current : Object.fromEntries(products.map((p) => [p.id, p.getkey_daily_limit == null ? "" : String(p.getkey_daily_limit)])));
      setProductFields(Object.fromEntries(products.map((p) => [p.id, { name: p.name, description: p.description || "", version: p.current_version || "" }])));
    } catch (e) { setNotice(e instanceof Error ? e.message : "Không tải được dữ liệu."); }
  }, [request, products]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const root = document.documentElement;
    if (theme !== "system") { root.dataset.theme = theme; return; }
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => { root.dataset.theme = media.matches ? "light" : "dark"; };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  async function toggleManualMaintenance() {
    setBusy(true); setNotice("");
    const next = !maintenance.manual_enabled;
    try {
      const data = await request("/api/maintenance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "toggle_manual", manual_enabled: next }) });
      setMaintenance((v: any) => ({ ...v, ...data.settings, starts_at: toLocalInput(data.settings.starts_at), ends_at: toLocalInput(data.settings.ends_at) }));
      setNotice(next ? "Đã bật bảo trì ngay lập tức." : "Đã dừng bảo trì thủ công.");
      await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Không thể đổi trạng thái bảo trì."); }
    finally { setBusy(false); }
  }

  async function saveMaintenance() {
    setBusy(true); setNotice("");
    try {
      const data = await request("/api/maintenance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...maintenance, starts_at: maintenance.starts_at ? new Date(maintenance.starts_at).toISOString() : null, ends_at: maintenance.ends_at ? new Date(maintenance.ends_at).toISOString() : null }) });
      setMaintenance((v: any) => ({ ...v, ...data.settings, starts_at: toLocalInput(data.settings.starts_at), ends_at: toLocalInput(data.settings.ends_at) }));
      setNotice("Đã lưu cấu hình bảo trì."); await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Lưu thất bại."); }
    finally { setBusy(false); }
  }

  async function saveLimit(product: Product) {
    setBusy(true);
    try {
      const raw = limits[product.id] ?? "";
      const value = raw.trim() === "" ? null : Number(raw);
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > 100000)) throw new Error("Giới hạn phải từ 1 đến 100000 hoặc để trống.");
      await request("/api/products/" + product.id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ getkey_daily_limit: value }) });
      setNotice("Đã cập nhật giới hạn GetKey cho " + product.name + "."); await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Cập nhật thất bại."); }
    finally { setBusy(false); }
  }

  async function saveProductSettings(product: Product) {
    setBusy(true);
    try {
      const fields = productFields[product.id] || { name: product.name, description: product.description || "", version: product.current_version || "" };
      await request("/api/products/" + product.id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: fields.name, description: fields.description, current_version: fields.version }) });
      setNotice("Đã lưu cài đặt sản phẩm " + product.name + ".");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Lưu cài đặt thất bại."); }
    finally { setBusy(false); }
  }

  async function createNotification(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await request("/api/admin-tools", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "notification", title, message, kind }) });
      setTitle(""); setMessage(""); setNotice("Đã tạo thông báo."); await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Tạo thông báo thất bại."); }
    finally { setBusy(false); }
  }

  async function markRead(id: string) {
    try { await request("/api/admin-tools", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "read-notification", id }) }); await load(); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Cập nhật thất bại."); }
  }

  async function createBackup() {
    setBusy(true);
    try {
      await request("/api/admin-tools", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "backup", label }) });
      setLabel(""); setNotice("Đã tạo bản sao lưu database."); await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Sao lưu thất bại."); }
    finally { setBusy(false); }
  }

  async function restoreBackup(id: string) {
    if (!confirm("Khôi phục sẽ gộp dữ liệu từ bản sao lưu, không xóa dữ liệu hiện tại. Tiếp tục?")) return;
    setBusy(true);
    try { const d = await request("/api/admin-tools", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", id }) }); setNotice(d.message); await load(); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Khôi phục thất bại."); }
    finally { setBusy(false); }
  }

  async function exportBackup() {
    try { const res = await fetch("/api/admin-tools?view=export"); if (!res.ok) throw new Error("Xuất dữ liệu thất bại."); const blob = await res.blob(); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "MR0C-backup.json"; a.click(); URL.revokeObjectURL(url); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Xuất dữ liệu thất bại."); }
  }

  async function importBackup(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const data = await request("/api/admin-tools", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "import-backup", payload: parsed.payload ?? parsed, label: file.name }) });
      setNotice("Đã nhập bản sao lưu: " + data.backup.label); await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "File sao lưu không hợp lệ."); }
    finally { setBusy(false); }
  }

  async function runSearch(e: FormEvent) {
    e.preventDefault();
    try { setSearchResults(await request("/api/admin-tools?view=search&q=" + encodeURIComponent(searchQuery))); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Tìm kiếm thất bại."); }
  }

  async function savePreferences() {
    try { await request("/api/admin-tools", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preferences", theme, widgets }) }); setNotice("Đã lưu tùy chỉnh dashboard."); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Lưu tùy chỉnh thất bại."); }
  }

  const tabs = [["dashboard","Bảng điều khiển"],["maintenance","Bảo trì"],["expiring","Cảnh báo hết hạn"],["activity","Nhật ký hoạt động"],["search","Tìm kiếm nâng cao"],["history","Lịch sử GetKey"],["analytics","Thống kê"],["notifications","Thông báo"],["backup","Sao lưu / Khôi phục"],["product-settings","Cài đặt sản phẩm"],["settings","Tùy chỉnh"]];
  const tabInfo: Record<string, { title: string; description: string }> = {
    dashboard: { title: "Bảng điều khiển", description: "Tóm tắt tình trạng hệ thống và các hoạt động quan trọng." },
    maintenance: { title: "Bảo trì và giới hạn GetKey", description: "Bật bảo trì thủ công hoặc theo lịch, chọn phạm vi áp dụng và đặt giới hạn cấp link theo từng sản phẩm." },
    expiring: { title: "Key sắp hết hạn", description: "Danh sách Key đang hoạt động và sẽ hết hạn trong 7 ngày tới." },
    activity: { title: "Nhật ký hoạt động", description: "Theo dõi các thao tác quản trị gần đây để kiểm tra thay đổi trong hệ thống." },
    search: { title: "Tìm kiếm toàn hệ thống", description: "Tìm nhanh Key, sản phẩm hoặc thiết bị. Nhập ít nhất 2 ký tự để bắt đầu." },
    history: { title: "Lịch sử GetKey", description: "Phân biệt link đã cấp và link còn trong kho, kèm thời điểm ghi nhận." },
    analytics: { title: "Thống kê hệ thống", description: "Các số liệu được lấy trực tiếp từ dữ liệu hiện có; dấu gạch ngang nghĩa là chưa có số liệu." },
    notifications: { title: "Thông báo quản trị", description: "Tạo thông báo nội bộ và đánh dấu thông báo đã đọc." },
    backup: { title: "Sao lưu và khôi phục", description: "Tạo bản sao lưu trong hệ thống, xuất JSON hoặc nhập bản sao lưu đã có. Khôi phục sẽ gộp dữ liệu, không xóa dữ liệu hiện tại." },
    "product-settings": { title: "Cài đặt sản phẩm", description: "Cập nhật tên hiển thị, mô tả và phiên bản hiện tại của từng sản phẩm." },
    settings: { title: "Tùy chỉnh bảng điều khiển", description: "Chọn giao diện và các thẻ thông tin muốn hiển thị trên Dashboard." }
  };
  return <section style={{ display: "grid", gap: 16 }}>
    <div className="manager-module-heading"><div><span>MR0C / ADMIN TOOLS</span><h2>{tabInfo[tab]?.title || "Công cụ quản trị"}</h2><p>{tabInfo[tab]?.description || "Công cụ vận hành hệ thống."}</p></div><button type="button" onClick={() => void load()} disabled={busy}>{busy ? "Đang tải..." : "Làm mới dữ liệu"}</button></div>
    {!hideNavigation && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {tabs.map(([id, name]) => <button key={id} type="button" onClick={() => changeTab(id)} style={{ ...button, background: tab === id ? "var(--blue2)" : "var(--panel2)", border: "1px solid var(--line2)" }}>{name}</button>)}
      <button type="button" onClick={() => void load()} style={{ ...button, marginLeft: "auto", background: "var(--panel2)", border: "1px solid var(--line2)" }}>Làm mới</button>
    </div>}
    {notice && <div role="status" style={{ ...panel, color: "var(--text2)" }}>{notice}</div>}

    {tab === "maintenance" && <>
      <div style={panel}>
        <h2 style={{ margin: 0 }}>Chế độ bảo trì</h2>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: 13 }}>Khóa Xác thực giấy phép và GET KEY trong phạm vi đã chọn. Dữ liệu và kho link được giữ nguyên.</p>
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <button type="button" disabled={busy} onClick={() => void toggleManualMaintenance()} style={{ ...button, background: maintenance.manual_enabled ? "#b45309" : "var(--blue2)" }}>
            {maintenance.manual_enabled ? "TẮT BẢO TRÌ THỦ CÔNG" : "BẬT BẢO TRÌ THỦ CÔNG"}
          </button>
          <span style={{ color: maintenance.manual_enabled ? "#d97706" : "var(--muted)", fontSize: 13, fontWeight: 700 }}>
            {maintenance.manual_enabled ? "Đang bật bảo trì thủ công" : "Bảo trì thủ công đang tắt"}
          </span>
        </div>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: 12 }}>Nút này hoạt động độc lập với lịch tự động. Tắt bảo trì thủ công không xóa hoặc tắt lịch đã cài.</p>
        <label style={field}>Thông báo hiển thị<input style={input} maxLength={500} value={maintenance.message || ""} onChange={e => setMaintenance((v: any) => ({ ...v, message: e.target.value }))} /></label>
        <label style={field}>Phạm vi<select style={input} value={maintenance.scope || "all"} onChange={e => setMaintenance((v: any) => ({ ...v, scope: e.target.value }))}><option value="all">Toàn bộ sản phẩm</option><option value="selected">Chỉ sản phẩm đã chọn</option></select></label>
        {maintenance.scope === "selected" && <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>{products.map(p => <label key={p.id} style={{ ...field, display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={(maintenance.product_ids || []).includes(p.product_id)} onChange={e => setMaintenance((v: any) => ({ ...v, product_ids: e.target.checked ? [...(v.product_ids || []), p.product_id] : (v.product_ids || []).filter((x: string) => x !== p.product_id) }))} />{p.name}</label>)}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
          <label style={field}>Lịch tự động — Bắt đầu<input type="datetime-local" style={input} value={maintenance.starts_at || ""} onChange={e => setMaintenance((v: any) => ({ ...v, starts_at: e.target.value }))} /></label>
          <label style={field}>Lịch tự động — Kết thúc<input type="datetime-local" style={input} value={maintenance.ends_at || ""} onChange={e => setMaintenance((v: any) => ({ ...v, ends_at: e.target.value }))} /></label>
        </div>
        <button disabled={busy} style={button} onClick={() => void saveMaintenance()}>Lưu lịch bảo trì</button>
      </div>
      <div style={panel}><h3 style={{ margin: 0 }}>Lịch sử bảo trì</h3>{events.length ? events.map((x:any) => <div key={x.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 9, fontSize: 12 }}><b>{x.action}</b> · {new Date(x.created_at).toLocaleString("vi-VN")}<div style={{ color: "var(--muted)" }}>{JSON.stringify(x.details)}</div></div>) : <p style={{ color: "var(--muted)" }}>Chưa có lịch sử.</p>}</div>
      <div style={panel}><h3 style={{ margin: 0 }}>Giới hạn GetKey theo sản phẩm</h3><p style={{ color: "var(--muted)", margin: 0, fontSize: 12 }}>Để trống để không giới hạn. Giới hạn tính theo ngày UTC và được kiểm tra đồng bộ ở database.</p>{products.map(p => <div key={p.id} style={{ display: "grid", gridTemplateColumns: "1fr minmax(90px,160px) auto", gap: 8, alignItems: "center" }}><b>{p.name}</b><input style={input} type="number" min="1" max="100000" placeholder="Không giới hạn" value={limits[p.id] ?? ""} onChange={e => setLimits(v => ({ ...v, [p.id]: e.target.value }))}/><button style={button} disabled={busy} onClick={() => void saveLimit(p)}>Lưu</button></div>)}</div>
    </>}

    {tab === "dashboard" && <div style={{ display: "grid", gap: 14 }}>
      {widgets.includes("stats") && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 10 }}>{[["Tổng License",metrics?.keys],["License hoạt động",metrics?.activeKeys],["Sản phẩm",metrics?.products],["Thiết bị",metrics?.devices]].map(([name,value]) => <div key={String(name)} style={panel}><small style={{ color: "var(--muted)" }}>{name}</small><strong style={{ fontSize: 25 }}>{value ?? "—"}</strong></div>)}</div>}
      {widgets.includes("analytics") && <div style={panel}><h3 style={{ margin: 0 }}>Phân tích nhanh</h3><p style={{ margin: 0 }}>GetKey còn: <b>{metrics?.getkeyAvailable ?? "—"}</b> · Đã cấp: <b>{metrics?.getkeyClaimed ?? "—"}</b> · Sản phẩm đang bật: <b>{metrics?.activeProducts ?? "—"}</b></p></div>}
      {widgets.includes("recent_activity") && <div style={panel}><h3 style={{ margin: 0 }}>Hoạt động gần đây</h3>{activity.slice(0,8).map(x => <div key={x.id} style={{ borderTop: "1px solid var(--line)", padding: "8px 0", fontSize: 12 }}><b>{x.summary}</b><div style={{ color: "var(--muted)" }}>{new Date(x.created_at).toLocaleString("vi-VN")}</div></div>)}</div>}
      {widgets.includes("notifications") && <div style={panel}><h3 style={{ margin: 0 }}>Thông báo mới</h3>{notifications.slice(0,5).map(n => <div key={n.id} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}><b>{n.title}</b><div style={{ fontSize: 12, color: "var(--muted)" }}>{n.message}</div></div>)}{!notifications.length && <p style={{ color: "var(--muted)" }}>Chưa có thông báo.</p>}</div>}
      {!widgets.length && <div style={panel}>Chưa chọn widget nào. Mở mục Tùy chỉnh để thêm widget.</div>}
    </div>}
    {tab === "search" && <div style={panel}><h2 style={{ margin: 0 }}>Tìm kiếm nâng cao</h2><form onSubmit={runSearch} style={{ display: "flex", gap: 8 }}><input style={input} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Tìm License Key, sản phẩm, thiết bị..." minLength={2}/><button style={button}>Tìm</button></form><h3>License Keys ({searchResults.keys?.length || 0})</h3>{(searchResults.keys || []).map((x:any) => <div key={x.id} style={{ padding: 8, borderTop: "1px solid var(--line)" }}><b>{x.key}</b> · {x.status}</div>)}<h3>Sản phẩm ({searchResults.products?.length || 0})</h3>{(searchResults.products || []).map((x:any) => <div key={x.id} style={{ padding: 8, borderTop: "1px solid var(--line)" }}><b>{x.name}</b> · {x.product_id} · {x.is_active ? "Đang bật" : "Đã tắt"}</div>)}<h3>Thiết bị ({searchResults.devices?.length || 0})</h3>{(searchResults.devices || []).map((x:any) => <div key={x.id} style={{ padding: 8, borderTop: "1px solid var(--line)" }}><b>{x.device_name || x.device_id}</b> · {x.revoked ? "Đã thu hồi" : "Hoạt động"}</div>)}</div>}
    {tab === "history" && <div style={panel}><h2 style={{ margin: 0 }}>Lịch sử GetKey</h2><p style={{ color: "var(--muted)", margin: 0, fontSize: 12 }}>Danh sách link đã được cấp và link còn trong kho.</p>{history.map(x => <div key={x.id} style={{ padding: "10px 0", borderTop: "1px solid var(--line)", display: "grid", gap: 4 }}><b>{x.product_id}</b><a href={x.short_url} target="_blank" rel="noreferrer" style={{ color: "var(--blue)" }}>{x.short_url}</a><small style={{ color: "var(--muted)" }}>{x.claimed_at ? "Đã cấp: " + new Date(x.claimed_at).toLocaleString("vi-VN") : "Chưa cấp"} · Thêm: {new Date(x.created_at).toLocaleString("vi-VN")}</small></div>)}</div>}
    {tab === "expiring" && <div style={panel}><h2 style={{ margin: 0 }}>License sắp hết hạn</h2><p style={{ color: "var(--muted)", margin: 0, fontSize: 12 }}>Các License đang hoạt động sẽ hết hạn trong 7 ngày tới.</p>{expiring.map((x:any) => <div key={x.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--line)", padding: "10px 0" }}><b className="mono">{x.key}</b><span>{new Date(x.expires_at).toLocaleString("vi-VN")}</span></div>)}{!expiring.length && <p>Không có License sắp hết hạn trong 7 ngày tới.</p>}</div>}
    {tab === "activity" && <div style={panel}><h2 style={{ margin: 0 }}>Nhật ký hoạt động</h2>{activity.map(x => <div key={x.id} style={{ borderTop: "1px solid var(--line)", padding: "10px 0", fontSize: 13 }}><b>{x.summary}</b><div style={{ color: "var(--muted)" }}>{x.entity_type} · {x.action} · {new Date(x.created_at).toLocaleString("vi-VN")}</div></div>)}{!activity.length && <p>Chưa có hoạt động.</p>}</div>}

    {tab === "analytics" && <div style={panel}><h2 style={{ margin: 0 }}>Thống kê sản phẩm</h2><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10 }}>{Object.entries({ "Tổng License": metrics?.keys, "License hoạt động": metrics?.activeKeys, "Sản phẩm": metrics?.products, "Sản phẩm bật": metrics?.activeProducts, "Thiết bị hoạt động": metrics?.devices, "GetKey còn": metrics?.getkeyAvailable, "GetKey đã lấy": metrics?.getkeyClaimed }).map(([k,v]) => <div key={k} style={{ background: "var(--bg2)", border: "1px solid var(--line)", borderRadius: 10, padding: 14 }}><small style={{ color: "var(--muted)" }}>{k}</small><div style={{ fontSize: 24, fontWeight: 800 }}>{v ?? "—"}</div></div>)}</div></div>}

    {tab === "notifications" && <>
      <form onSubmit={createNotification} style={panel}><h2 style={{ margin: 0 }}>Tạo thông báo Admin</h2><label style={field}>Tiêu đề<input style={input} value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required /></label><label style={field}>Nội dung<textarea style={input} value={message} onChange={e => setMessage(e.target.value)} maxLength={1000} required /></label><label style={field}>Loại<select style={input} value={kind} onChange={e => setKind(e.target.value)}><option value="info">Thông tin</option><option value="success">Thành công</option><option value="warning">Cảnh báo</option><option value="error">Lỗi</option></select></label><button style={button} disabled={busy}>Tạo thông báo</button></form>
      <div style={panel}><h3 style={{ margin: 0 }}>Thông báo</h3>{notifications.map(n => <div key={n.id} style={{ borderTop: "1px solid var(--line)", padding: 10, opacity: n.read_at ? .65 : 1 }}><b>{n.title}</b> · {n.kind}<p style={{ margin: "5px 0" }}>{n.message}</p><small style={{ color: "var(--muted)" }}>{new Date(n.created_at).toLocaleString("vi-VN")}</small>{!n.read_at && <button style={{ ...button, marginLeft: 10, padding: "5px 9px" }} onClick={() => void markRead(n.id)}>Đánh dấu đã đọc</button>}</div>)}</div>
    </>}

    {tab === "backup" && <>
      <div style={panel}><h2 style={{ margin: 0 }}>Sao lưu và xuất dữ liệu</h2><label style={field}>Tên bản sao lưu<input style={input} value={label} onChange={e => setLabel(e.target.value)} placeholder="Ví dụ: Trước khi cập nhật"/></label><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button style={button} disabled={busy} onClick={() => void createBackup()}>Tạo bản sao lưu trong database</button><button style={button} onClick={() => void exportBackup()}>Xuất JSON về máy</button></div><label style={field}>Nhập file JSON sao lưu<input style={input} type="file" accept="application/json,.json" onChange={e => void importBackup(e.target.files?.[0])}/></label></div>
      <div style={panel}><h3 style={{ margin: 0 }}>Bản sao lưu đã tạo</h3>{backups.map(b => <div key={b.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", borderTop: "1px solid var(--line)", padding: "10px 0" }}><div><b>{b.label}</b><div style={{ color: "var(--muted)", fontSize: 12 }}>{new Date(b.created_at).toLocaleString("vi-VN")} {b.restored_at ? "· Đã khôi phục" : ""}</div></div><button style={button} disabled={busy} onClick={() => void restoreBackup(b.id)}>Khôi phục</button></div>)}</div>
    </>}

    {tab === "product-settings" && <div style={panel}><h2 style={{ margin: 0 }}>Cài đặt sản phẩm</h2><p style={{ color: "var(--muted)", margin: 0, fontSize: 12 }}>Chỉnh tên hiển thị, mô tả và phiên bản cho từng sản phẩm.</p>{products.map(p => { const v = productFields[p.id] || { name: p.name, description: p.description || "", version: p.current_version || "" }; return <div key={p.id} style={{ display: "grid", gap: 9, borderTop: "1px solid var(--line)", paddingTop: 12 }}><b>{p.product_id}</b><label style={field}>Tên<input style={input} value={v.name} onChange={e => setProductFields(s => ({ ...s, [p.id]: { ...v, name: e.target.value } }))}/></label><label style={field}>Mô tả<textarea style={input} value={v.description} onChange={e => setProductFields(s => ({ ...s, [p.id]: { ...v, description: e.target.value } }))}/></label><label style={field}>Phiên bản<input style={input} value={v.version} onChange={e => setProductFields(s => ({ ...s, [p.id]: { ...v, version: e.target.value } }))}/></label><button style={button} disabled={busy} onClick={() => void saveProductSettings(p)}>Lưu {p.name}</button></div>; })}</div>}
    {tab === "settings" && <div style={panel}><h2 style={{ margin: 0 }}>Tùy chỉnh dashboard</h2><label style={field}>Giao diện<select style={input} value={theme} onChange={e => setTheme(e.target.value)}><option value="dark">Tối</option><option value="light">Sáng</option><option value="system">Theo thiết bị</option></select></label><div style={{ display: "grid", gap: 8 }}>{[["stats","Thẻ thống kê"],["recent_activity","Hoạt động gần đây"],["notifications","Thông báo"],["analytics","Phân tích"]].map(([id,name]) => <label key={id} style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={widgets.includes(id)} onChange={e => setWidgets(v => e.target.checked ? [...v,id] : v.filter(x => x !== id))}/>{name}</label>)}</div><button style={button} onClick={() => void savePreferences()}>Lưu tùy chỉnh</button></div>}
  </section>;
}
