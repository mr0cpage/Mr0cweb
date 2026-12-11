"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Copy, Eraser, LoaderCircle, Send, Sparkles, TerminalSquare, Wrench } from "lucide-react";

type Message = { id: string; role: "user" | "assistant"; content: string };
const STORAGE_KEY = "mroc-ai-assistant-v1";
const panel: React.CSSProperties = {
  background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 16,
  padding: 16, display: "grid", gap: 14, minWidth: 0
};
const button: React.CSSProperties = {
  border: "1px solid var(--line2)", background: "var(--panel2)", color: "var(--text)",
  borderRadius: 10, padding: "9px 12px", fontWeight: 700, cursor: "pointer"
};

const suggestions = [
  { label: "Giải thích kiến trúc MR0C", prompt: "Hãy giải thích kiến trúc MR0C hiện tại và vai trò của từng hệ thống." },
  { label: "Gỡ lỗi build", prompt: "Mình đang gặp lỗi build. Hãy hướng dẫn mình gửi đúng log và phân tích theo từng bước." },
  { label: "Phân tích API", prompt: "Hãy hướng dẫn cách kiểm tra một API MR0C bị lỗi 401, 403 hoặc 500." },
  { label: "Tích hợp sản phẩm", prompt: "Hãy hướng dẫn tích hợp License MR0C vào một sản phẩm mới, ưu tiên giữ an toàn key." }
];

export default function MrocAssistant() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(saved)) {
        setMessages(saved.filter((m: Message) =>
          m && (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string"
        ).slice(-30));
      }
    } catch {}
  }, []);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30))); } catch {}
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(text = input) {
    const content = text.trim();
    if (!content || busy) return;
    const userMessage: Message = { id: crypto.randomUUID(), role: "user", content };
    const next = [...messages, userMessage].slice(-30);
    setMessages(next);
    setInput("");
    setError("");
    setBusy(true);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.slice(-12).map(({ role, content: value }) => ({ role, content: value }))
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Không gửi được câu hỏi.");
      setMessages(current => [...current, {
        id: crypto.randomUUID(), role: "assistant", content: data.answer
      }].slice(-30));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không kết nối được AI.");
    } finally {
      setBusy(false);
    }
  }

  function clearChat() {
    setMessages([]);
    setError("");
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }

  async function copyText(value: string) {
    try { await navigator.clipboard.writeText(value); } catch {}
  }

  return (
    <section style={{ display: "grid", gap: 14, minWidth: 0 }}>
      <div style={{
        ...panel,
        background: "radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.2),transparent 45%),var(--panel)"
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 46, height: 46, display: "grid", placeItems: "center", borderRadius: 14, background: "rgba(109,140,255,.18)", color: "var(--blue)" }}>
              <Bot size={25} />
            </div>
            <div>
              <div style={{ fontSize: 11, letterSpacing: 2, color: "var(--blue)", fontWeight: 800 }}>MR0C INTELLIGENCE</div>
              <h2 style={{ margin: "4px 0", fontSize: 22 }}>Cậu Chủ Nhỏ MR0C</h2>
              <div style={{ color: "var(--muted)", fontSize: 12 }}>Hỏi đáp hệ thống · Phân tích log · Hỗ trợ lập trình</div>
            </div>
          </div>
          <button type="button" style={button} onClick={clearChat}><Eraser size={15} style={{ verticalAlign: "middle" }} /> Xóa hội thoại</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {suggestions.map(item => (
            <button key={item.label} type="button" style={button} disabled={busy} onClick={() => void send(item.prompt)}>
              <Sparkles size={14} style={{ verticalAlign: "middle" }} /> {item.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ ...panel, minHeight: 360 }}>
        {messages.length === 0 ? (
          <div style={{ display: "grid", placeItems: "center", textAlign: "center", padding: "36px 12px", gap: 10 }}>
            <div style={{ color: "var(--blue)" }}><Bot size={42} /></div>
            <h3 style={{ margin: 0 }}>Mình là Cậu Chủ Nhỏ MR0C</h3>
            <p style={{ margin: 0, maxWidth: 520, color: "var(--muted)", fontSize: 13 }}>
              Hỏi về MR0C hoặc dán nguyên văn lỗi build, API, SQL hay Vercel. Mình sẽ phân tích nguyên nhân và hướng sửa.
            </p>
            <div style={{ display: "flex", gap: 7, alignItems: "center", color: "var(--muted)", fontSize: 12 }}>
              <TerminalSquare size={15} /> Nhớ che token, mật khẩu và khóa riêng trước khi gửi log.
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {messages.map(message => (
              <article key={message.id} style={{
                display: "grid", gap: 7, justifyItems: message.role === "user" ? "end" : "start"
              }}>
                <div style={{
                  maxWidth: "min(92%,800px)", padding: "12px 14px", borderRadius: 13,
                  background: message.role === "user" ? "rgba(109,140,255,.18)" : "var(--panel2)",
                  border: "1px solid var(--line)", color: "var(--text)",
                  whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.65, fontSize: 13
                }}>
                  <div style={{ fontSize: 10, color: "var(--muted)", fontWeight: 800, marginBottom: 6 }}>
                    {message.role === "user" ? "BẠN" : "CẬU CHỦ NHỎ MR0C"}
                  </div>
                  {message.content}
                </div>
                {message.role === "assistant" && (
                  <button type="button" style={{ ...button, padding: "5px 8px", fontSize: 11 }} onClick={() => void copyText(message.content)}>
                    <Copy size={12} style={{ verticalAlign: "middle" }} /> Sao chép
                  </button>
                )}
              </article>
            ))}
            {busy && <div style={{ color: "var(--muted)", display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}><LoaderCircle size={16} /> Cậu Chủ Nhỏ đang phân tích...</div>}
            <div ref={bottomRef} />
          </div>
        )}
        {error && <div role="alert" style={{ color: "#fca5a5", background: "rgba(180,70,70,.1)", border: "1px solid rgba(180,70,70,.35)", padding: 11, borderRadius: 10, fontSize: 13 }}>{error}</div>}
      </div>

      <form onSubmit={e => { e.preventDefault(); void send(); }} style={{ ...panel, gap: 10 }}>
        <label htmlFor="mroc-ai-input" style={{ fontSize: 12, color: "var(--muted)", fontWeight: 700 }}>CÂU HỎI HOẶC LOG LỖI</label>
        <textarea
          id="mroc-ai-input"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ví dụ: dán lỗi TypeScript / Vercel Build Logs / API response vào đây..."
          rows={4}
          maxLength={6000}
          disabled={busy}
          style={{ width: "100%", resize: "vertical", minHeight: 100, boxSizing: "border-box", background: "var(--bg2)", color: "var(--text)", border: "1px solid var(--line2)", borderRadius: 10, padding: 12, font: "inherit", fontSize: 13, lineHeight: 1.6 }}
        />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ color: "var(--muted)", fontSize: 11 }}><Wrench size={13} style={{ verticalAlign: "middle" }} /> Tối đa 6.000 ký tự mỗi tin nhắn · Lịch sử lưu trên trình duyệt này</span>
          <button type="submit" disabled={busy || !input.trim()} style={{ ...button, background: "var(--blue2)", color: "#fff", opacity: busy || !input.trim() ? .55 : 1 }}>
            {busy ? <LoaderCircle size={15} /> : <Send size={15} />} Gửi cho MR0C AI
          </button>
        </div>
      </form>
    </section>
  );
}
