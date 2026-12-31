"use client";
import { useState } from "react";
import Link from "next/link";

const field: React.CSSProperties = { display: "block", width: "100%", marginTop: 6, background: "#0b1220", border: "1px solid #34425c", borderRadius: 9, padding: 11, color: "#eef2ff", boxSizing: "border-box" };

export default function ResetKeyPage() {
  const [form, setForm] = useState({ email: "", reason: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/reset-key/request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không gửi được yêu cầu.");
      setDone(data.message);
      setForm({ email: "", reason: "", website: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gửi được yêu cầu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#0b1020", color: "#eef2ff", padding: "24px 16px", display: "grid", placeItems: "center", boxSizing: "border-box" }}>
      <section style={{ width: "min(100%, 560px)", background: "#121a2c", border: "1px solid #29364d", borderRadius: 18, padding: 24, display: "grid", gap: 16 }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "linear-gradient(135deg,#3b82f6,#8b5cf6)", display: "grid", placeItems: "center", fontWeight: 800 }}>M</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>Khôi phục mật khẩu · MR0C Manager</h1>
            <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>Dành cho tài khoản Server Owner, Owner và Modder. Server Owner sẽ duyệt trước khi gửi liên kết khôi phục tới email của tài khoản.</p>
          </div>
        </header>

        {done ? (
          <div style={{ background: "#102d28", border: "1px solid #236b58", padding: 16, borderRadius: 12 }}>
            <b>Đã ghi nhận.</b>
            <p style={{ margin: "8px 0 0" }}>{done}</p>
            <button type="button" onClick={() => setDone("")} style={{ marginTop: 10, padding: "9px 14px", border: 0, borderRadius: 9, background: "#3b82f6", color: "#fff", fontWeight: 700 }}>Gửi yêu cầu khác</button>
          </div>
        ) : (
          <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
            <label>Email tài khoản
              <input style={field} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required autoComplete="email" />
            </label>
            <label>Lý do (10–500 ký tự)
              <textarea style={{ ...field, minHeight: 96, resize: "vertical" }} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} maxLength={500} required />
            </label>
            <input tabIndex={-1} aria-hidden="true" autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
            {error && <div style={{ color: "#fca5a5", background: "#2a1517", border: "1px solid #6b2a31", padding: 10, borderRadius: 9 }}>{error}</div>}
            <button type="submit" disabled={busy} style={{ padding: 12, border: 0, borderRadius: 10, background: "#3b82f6", color: "#fff", fontWeight: 800, opacity: busy ? 0.6 : 1 }}>
              {busy ? "Đang gửi..." : "Gửi yêu cầu"}
            </button>
          </form>
        )}
        <Link href="/" style={{ color: "#94a3b8", fontSize: 14 }}>← Về trang chủ</Link>
      </section>
    </main>
  );
}
