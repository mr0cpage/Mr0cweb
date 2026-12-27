"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ALLOWED_VARS, SAMPLE_VARS, TEMPLATE_KEYS, renderTemplate, type TemplateConfig, type TemplateKey,
} from "@/lib/resetKeyTemplates";

type Row = {
  id: string; request_id: string; product_id: string; key_masked: string; requester_role: string;
  requester_name: string; requester_email: string | null; reason: string; status: string;
  requested_at: string; expires_at: string; processed_at: string | null; rejection_reason: string | null;
  failure_reason: string | null; revoked_device_count: number | null;
};
type Tpl = { key: TemplateKey; config: TemplateConfig; defaults: TemplateConfig; customized: boolean };

const box: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 12, padding: 14, background: "var(--panel)", display: "grid", gap: 10 };
const field: React.CSSProperties = { width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid var(--line2)", background: "var(--bg2)", color: "var(--text)", boxSizing: "border-box" };
const btn: React.CSSProperties = { padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "var(--blue2)", fontWeight: 700 };
const danger: React.CSSProperties = { ...btn, background: "#b91c1c" };
const STATUS_LABEL: Record<string, string> = { pending: "Chờ duyệt", processing: "Đang xử lý", completed: "Hoàn tất", rejected: "Từ chối", failed: "Thất bại", expired: "Hết hạn" };
const ROLE_LABEL: Record<string, string> = { user: "User", modder: "Modder", owner: "Owner" };

export default function ResetKeyCenter() {
  const [section, setSection] = useState<"requests" | "templates">("requests");
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [deliveries, setDeliveries] = useState<Record<string, { sent: number; failed: number }>>({});
  const [filter, setFilter] = useState({ status: "", q: "" });
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);

  const loadRequests = useCallback(async () => {
    const qs = new URLSearchParams();
    if (filter.status) qs.set("status", filter.status);
    if (filter.q.trim()) qs.set("q", filter.q.trim());
    const res = await fetch(`/api/reset-key/admin?${qs.toString()}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (res.status === 403) { setForbidden(true); return; }
    if (!res.ok) { setError(data.error || "Không tải được yêu cầu."); return; }
    setRows(data.rows ?? []);
    setStats(data.stats ?? {});
    setDeliveries(data.deliveries ?? {});
  }, [filter]);

  useEffect(() => { if (section === "requests") loadRequests(); }, [section, loadRequests]);

  async function review(row: Row, action: "approve" | "reject", confirmSelf = false) {
    setError(""); setNotice("");
    if (action === "approve" && !confirmSelf && !window.confirm(`Duyệt ${row.request_id}? Toàn bộ thiết bị đang gắn với key sẽ bị thu hồi.`)) return;
    if (action === "reject" && (rejectReason[row.id] ?? "").trim().length < 3) { setError("Nhập lý do từ chối trước khi từ chối."); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/reset-key/admin", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "approve"
          ? { action, id: row.id, confirm_self: confirmSelf }
          : { action, id: row.id, reason: rejectReason[row.id] }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.code === "confirm_self" && window.confirm(data.error)) {
        setBusy(false);
        return review(row, action, true);
      }
      if (!res.ok) throw new Error(data.error || "Thao tác thất bại.");
      setNotice(action === "approve" ? `Đã reset ${row.request_id}: thu hồi ${data.revoked_count ?? 0} thiết bị.` : `Đã từ chối ${row.request_id}.`);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  }

  if (forbidden) {
    return <div style={box}><h3>Reset Key</h3><p>Chỉ Server Owner mới được duyệt và cấu hình Reset Key.</p></div>;
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {([["requests", "Yêu cầu reset"], ["templates", "Email template"]] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)} style={{ ...btn, background: section === id ? "var(--blue2)" : "var(--bg2)", color: section === id ? "#fff" : "var(--text)" }}>{label}</button>
        ))}
      </div>
      {notice && <div style={{ ...box, borderColor: "#236b58" }}>{notice}</div>}
      {error && <div style={{ ...box, borderColor: "#6b2a31", color: "#fca5a5" }}>{error}</div>}

      {section === "requests" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10 }}>
            {["total", "pending", "completed", "rejected", "failed", "expired"].map((k) => (
              <div key={k} style={box}><span style={{ color: "var(--muted,#94a3b8)", fontSize: 13 }}>{k === "total" ? "Tổng" : STATUS_LABEL[k]}</span><b style={{ fontSize: 22 }}>{stats[k] ?? 0}</b></div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
            <select style={field} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
              <option value="">Tất cả trạng thái</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input style={field} placeholder="Tìm theo mã yêu cầu RST-…" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
          </div>
          {rows.length === 0 && <div style={box}>Chưa có yêu cầu nào khớp bộ lọc.</div>}
          {rows.map((r) => {
            const d = deliveries[r.id];
            const open = r.status === "pending";
            return (
              <div key={r.id} style={{ ...box, borderLeft: `4px solid ${open ? "#f59e0b" : r.status === "completed" ? "#22c55e" : "#64748b"}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <b>{r.request_id}</b>
                  <span>{STATUS_LABEL[r.status] ?? r.status}</span>
                </div>
                <div style={{ fontSize: 14, color: "var(--muted,#94a3b8)" }}>
                  {ROLE_LABEL[r.requester_role] ?? r.requester_role} · {r.requester_name} · {r.product_id} · key {r.key_masked}
                </div>
                <div style={{ fontSize: 14 }}>Lý do: {r.reason}</div>
                <div style={{ fontSize: 13, color: "var(--muted,#94a3b8)" }}>
                  Gửi: {new Date(r.requested_at).toLocaleString("vi-VN")} · Hết hạn: {new Date(r.expires_at).toLocaleString("vi-VN")}
                  {d && <> · Gmail: {d.sent} gửi được, {d.failed} lỗi</>}
                  {r.revoked_device_count !== null && <> · Đã thu hồi {r.revoked_device_count} thiết bị</>}
                  {r.rejection_reason && <> · Từ chối: {r.rejection_reason}</>}
                  {r.failure_reason && <> · Lỗi: {r.failure_reason}</>}
                </div>
                {open && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 8, alignItems: "start" }}>
                    <button type="button" disabled={busy} onClick={() => review(r, "approve")} style={btn}>Duyệt và reset</button>
                    <input style={field} placeholder="Lý do từ chối" value={rejectReason[r.id] ?? ""} onChange={(e) => setRejectReason({ ...rejectReason, [r.id]: e.target.value })} />
                    <button type="button" disabled={busy} onClick={() => review(r, "reject")} style={danger}>Từ chối</button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {section === "templates" && <TemplateEditor onError={setError} onNotice={setNotice} />}
    </div>
  );
}

function TemplateEditor({ onError, onNotice }: { onError: (m: string) => void; onNotice: (m: string) => void }) {
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [active, setActive] = useState<TemplateKey>("owner");
  const [draft, setDraft] = useState<TemplateConfig | null>(null);
  const [recipients, setRecipients] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/reset-key/templates", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { onError(data.error || "Không tải được template."); return; }
    setTpls(data.templates);
  }, [onError]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = tpls.find((x) => x.key === active);
    if (t) { setDraft({ ...t.config }); setRecipients((t.config.recipients ?? []).join(", ")); }
  }, [active, tpls]);

  async function save(config: TemplateConfig) {
    setBusy(true); onError("");
    const payload = active === "admin"
      ? { ...config, recipients: recipients.split(/[\s,;]+/).filter(Boolean) }
      : config;
    const res = await fetch("/api/reset-key/templates", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ template_key: active, config: payload }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { onError(data.error || "Không lưu được template."); return; }
    onNotice(`Đã lưu template ${active}.`);
    await load();
  }

  async function test() {
    setBusy(true); onError("");
    const res = await fetch("/api/reset-key/templates", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test", template_key: active }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { onError(data.error || "Gửi thử thất bại."); return; }
    onNotice(data.ok ? "Gửi thử thành công." : "Gửi thử có lỗi. Kiểm tra SMTP_USER và App Password.");
  }

  if (!draft) return <div style={box}>Đang tải template...</div>;
  const set = (k: keyof TemplateConfig, v: string) => setDraft({ ...draft, [k]: v });
  const preview = (s: string) => renderTemplate(s, SAMPLE_VARS);

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {TEMPLATE_KEYS.map((k) => (
          <button key={k} type="button" onClick={() => setActive(k)} style={{ ...btn, background: active === k ? "var(--blue2)" : "var(--bg2)", color: active === k ? "#fff" : "var(--text)" }}>{k}</button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 14 }}>
        <div style={box}>
          {(["display_name", "subject", "heading", "footer", "signature", "avatar_url", "reply_to"] as const).map((k) => (
            <label key={k} style={{ display: "grid", gap: 4, fontSize: 13 }}>{k}
              <input style={field} value={draft[k] ?? ""} onChange={(e) => set(k, e.target.value)} />
            </label>
          ))}
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Màu thương hiệu
            <input style={{ ...field, height: 40 }} type="color" value={draft.brand_color} onChange={(e) => set("brand_color", e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Nội dung
            <textarea style={{ ...field, minHeight: 160 }} value={draft.body} onChange={(e) => set("body", e.target.value)} />
          </label>
          {active === "admin" && (
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Gmail nhận thông báo (tối đa 5, cách nhau bằng dấu phẩy)
              <textarea style={{ ...field, minHeight: 60 }} value={recipients} onChange={(e) => setRecipients(e.target.value)} />
            </label>
          )}
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted,#94a3b8)" }}>Biến dùng được: {ALLOWED_VARS.map((v) => `{{${v}}}`).join(" ")}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={busy} onClick={() => save(draft)} style={btn}>Lưu</button>
            <button type="button" disabled={busy} onClick={test} style={btn}>Gửi thử</button>
            <button type="button" disabled={busy} onClick={() => { setDraft({ ...tpls.find((x) => x.key === active)!.defaults }); }} style={{ ...btn, background: "var(--bg2)", color: "var(--text)" }}>Khôi phục mặc định</button>
          </div>
        </div>
        <div style={box}>
          <b>Xem trước (dữ liệu mẫu)</b>
          <div style={{ fontSize: 13, color: "var(--muted,#94a3b8)" }}>Tiêu đề: {preview(draft.subject)}</div>
          <h3 style={{ margin: "6px 0" }}>{preview(draft.heading)}</h3>
          <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{preview(draft.body)}</div>
          <div style={{ fontSize: 12, color: "var(--muted,#94a3b8)", marginTop: 8 }}>{preview(draft.footer)}</div>
          <div style={{ fontSize: 13 }}>{preview(draft.signature)}</div>
        </div>
      </div>
    </div>
  );
}
