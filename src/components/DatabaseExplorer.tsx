"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Database, RefreshCw, Search, ChevronDown, ChevronRight } from "lucide-react";

type Column = { name: string; type: string; nullable: boolean };
type TableInfo = { name: string; rows: number; columns: Column[] };
const panel: React.CSSProperties = { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 14, padding: 15, minWidth: 0 };
const button: React.CSSProperties = { border: "1px solid var(--line2)", background: "var(--panel2)", color: "var(--text)", borderRadius: 9, padding: "8px 11px", cursor: "pointer", fontWeight: 700 };

export default function DatabaseExplorer() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [generatedAt, setGeneratedAt] = useState("");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/database-explorer", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không tải được database.");
      setTables(data.tables || []);
      setGeneratedAt(data.generated_at || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được database.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const visible = useMemo(() => tables.filter(table =>
    (table.name + " " + table.columns.map(column => column.name).join(" ")).toLowerCase().includes(query.toLowerCase())
  ), [tables, query]);
  const totalRows = tables.reduce((sum, table) => sum + Number(table.rows || 0), 0);

  return <section style={{ display: "grid", gap: 14 }}>
    <div style={{ ...panel, display: "grid", gap: 12, background: "radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.16),transparent 45%),var(--panel)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 11, alignItems: "center" }}><Database size={25} color="var(--blue)" /><div><small style={{ letterSpacing: 2, color: "var(--blue)", fontWeight: 800 }}>MR0C DATA LAYER</small><h2 style={{ margin: "3px 0" }}>Database Explorer</h2></div></div>
        <button type="button" style={button} disabled={loading} onClick={() => void load()}><RefreshCw size={14} style={{ verticalAlign: "middle" }} /> Làm mới</button>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", color: "var(--muted)", fontSize: 12 }}>
        <span>{tables.length} bảng an toàn</span><span>{totalRows.toLocaleString("vi-VN")} bản ghi</span><span>{generatedAt ? "Cập nhật " + new Date(generatedAt).toLocaleString("vi-VN") : "Chưa cập nhật"}</span>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--line2)", borderRadius: 9, padding: "8px 10px", background: "var(--bg2)" }}>
        <Search size={15} color="var(--muted)" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm bảng hoặc cột..." style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: "transparent", color: "var(--text)" }} />
      </label>
    </div>
    {error && <div role="alert" style={{ ...panel, color: "#fca5a5" }}>{error}</div>}
    {loading ? <div style={panel}>Đang đọc metadata database...</div> : visible.map(table => {
      const open = expanded.includes(table.name);
      return <article key={table.name} style={{ ...panel, display: "grid", gap: 10 }}>
        <button type="button" onClick={() => setExpanded(v => open ? v.filter(x => x !== table.name) : [...v, table.name])} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, border: 0, padding: 0, background: "transparent", color: "var(--text)", textAlign: "left", cursor: "pointer" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 9 }}>{open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}<b style={{ fontFamily: "monospace" }}>{table.name}</b></span>
          <span style={{ color: "var(--muted)", fontSize: 12 }}>{Number(table.rows).toLocaleString("vi-VN")} rows · {table.columns.length} columns</span>
        </button>
        {open && <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}><thead><tr><th style={{ textAlign: "left", padding: 8 }}>Tên cột</th><th style={{ textAlign: "left", padding: 8 }}>Kiểu dữ liệu</th><th style={{ textAlign: "left", padding: 8 }}>Cho phép NULL</th></tr></thead><tbody>{table.columns.map(column => <tr key={column.name} style={{ borderTop: "1px solid var(--line)" }}><td style={{ padding: 8, fontFamily: "monospace" }}>{column.name}</td><td style={{ padding: 8 }}>{column.type}</td><td style={{ padding: 8 }}>{column.nullable ? "Có" : "Không"}</td></tr>)}</tbody></table></div>}
      </article>;
    })}
    {!loading && !visible.length && <div style={panel}>Không tìm thấy bảng hoặc cột phù hợp.</div>}
    <div style={{ ...panel, color: "var(--muted)", fontSize: 12 }}>Chế độ chỉ đọc: công cụ này chỉ hiển thị metadata và số lượng bản ghi của danh sách bảng đã cho phép. Không có trình chạy SQL tự do, không hiển thị License Key, token hay dữ liệu cá nhân.</div>
  </section>;
}
