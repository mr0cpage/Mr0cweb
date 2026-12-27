"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Bot, Clock3, MessageSquare, Plus, Send, Sparkles, Trash2 } from "lucide-react";

type Agent = { id: string; agent_key: string; name: string; description: string; avatar: string };
type Message = { id?: string; role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; updated_at: string };

export default function AiAssistant() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentKey, setAgentKey] = useState("assistant");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const response = await fetch("/api/ai/conversations", { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) setConversations(data.conversations || []);
    else setError(data.error || "Không tải được lịch sử.");
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/ai/agents", { cache: "no-store" }).then(r => r.json().then(d => ({ ok: r.ok, data: d }))),
      fetch("/api/ai/conversations", { cache: "no-store" }).then(r => r.json().then(d => ({ ok: r.ok, data: d }))),
    ]).then(([a, c]) => {
      if (!active) return;
      if (a.ok) { setAgents(a.data.agents || []); if (a.data.agents?.length) setAgentKey(a.data.agents.find((x: Agent) => x.agent_key === "assistant")?.agent_key || a.data.agents[0].agent_key); }
      else setError(a.data.error || "Không thể tải AI Agents.");
      if (c.ok) setConversations(c.data.conversations || []);
      else setError(c.data.error || "Không thể tải lịch sử hội thoại.");
    }).catch(() => { if (active) setError("Không thể kết nối MR0C AI."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function openConversation(id: string) {
    setError(""); setConversationId(id);
    const response = await fetch("/api/ai/messages?conversation_id=" + encodeURIComponent(id), { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setError(data.error || "Không tải được hội thoại."); return; }
    setMessages(data.messages || []);
  }

  async function newChat() {
    setConversationId(""); setMessages([]); setError("");
  }

  async function deleteConversation(id: string) {
    const response = await fetch("/api/ai/conversations?id=" + encodeURIComponent(id), { method: "DELETE" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setError(data.error || "Không xóa được hội thoại."); return; }
    setConversations(prev => prev.filter(x => x.id !== id));
    if (conversationId === id) newChat();
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput(""); setError(""); setSending(true);
    setMessages(prev => [...prev, { role: "user", content: text }, { role: "assistant", content: "" }]);
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, agent_key: agentKey, conversation_id: conversationId || undefined }),
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "MR0C AI không thể xử lý yêu cầu.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";
        for (const event of events) {
          const lines = event.split("\n");
          const type = lines.find(x => x.startsWith("event:"))?.slice(6).trim();
          const raw = lines.find(x => x.startsWith("data:"))?.slice(5).trim();
          if (!raw) continue;
          let payload: any;
          try { payload = JSON.parse(raw); } catch { continue; }
          if (type === "meta" && payload.conversation_id) {
            setConversationId(payload.conversation_id);
            void loadConversations();
          } else if (type === "delta" && typeof payload.text === "string") {
            setMessages(prev => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.role === "assistant") next[next.length - 1] = { ...last, content: last.content + payload.text };
              return next;
            });
          } else if (type === "error") {
            setError(payload.message || "Luồng AI bị gián đoạn.");
          }
        }
      }
      await loadConversations();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi gửi yêu cầu.");
      setMessages(prev => prev.map((m, i) => i === prev.length - 1 && m.role === "assistant" && !m.content ? { ...m, content: "Không thể tạo phản hồi." } : m));
    } finally { setSending(false); }
  }

  const selectedAgent = agents.find(a => a.agent_key === agentKey);
  return <main style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(220px,280px) 1fr", background: "var(--bg, #0b1018)", color: "var(--text, #e8edf7)" }}>
    <aside style={{ borderRight: "1px solid var(--line)", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
      <a href="/" className="plain" style={{ textDecoration: "none", width: "fit-content" }}><ArrowLeft size={15}/> MR0C Manager</a>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Sparkles size={20}/><b>MR0C AI</b></div>
      <button className="primary" type="button" onClick={newChat}><Plus size={15}/> New Chat</button>
      <label>AI Agent<select value={agentKey} onChange={e => setAgentKey(e.target.value)}>{agents.map(a => <option key={a.id} value={a.agent_key}>{a.name}</option>)}</select></label>
      <div className="muted" style={{ fontSize: 12 }}>Lịch sử hội thoại</div>
      <div style={{ display: "grid", gap: 6, overflowY: "auto" }}>
        {conversations.map(c => <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button className="plain" type="button" onClick={() => void openConversation(c.id)} style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><MessageSquare size={13}/> {c.title}</button>
          <button className="plain" type="button" aria-label="Xóa hội thoại" onClick={() => void deleteConversation(c.id)}><Trash2 size={13}/></button>
        </div>)}
        {!conversations.length && <span className="muted" style={{ fontSize: 12 }}>Chưa có hội thoại.</span>}
      </div>
      <div style={{ marginTop: "auto", fontSize: 11 }} className="muted">Chỉ tài khoản của bạn xem được lịch sử này.</div>
    </aside>
    <section style={{ display: "flex", flexDirection: "column", minHeight: "100vh", minWidth: 0 }}>
      <header style={{ padding: "14px 20px", borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 10 }}>
        <Bot size={18}/><div><b>{selectedAgent?.name || "MR0C AI Assistant"}</b><div className="muted" style={{ fontSize: 12 }}>{selectedAgent?.description || "Trợ lý AI đa năng"}</div></div>
      </header>
      {error && <div className="alert error" style={{ margin: 12 }}>{error}</div>}
      <div style={{ flex: 1, overflowY: "auto", padding: "24px max(16px, calc((100% - 850px) / 2))", display: "grid", alignContent: "start", gap: 16 }}>
        {loading && <p className="muted">Đang tải MR0C AI...</p>}
        {!loading && !agents.length && <div style={{ maxWidth: 620, margin: "12vh auto", textAlign: "center", display: "grid", gap: 10 }}>
          <Sparkles size={34} style={{ margin: "auto" }}/><h2 style={{ margin: 0 }}>MR0C AI chưa được kích hoạt</h2>
          <p className="muted">CHỦ SERVER cần cấu hình Provider, Model, bật AI toàn hệ thống và kích hoạt ít nhất một Agent trong AI Control Center.</p>
        </div>}
        {!messages.length && agents.length > 0 && <div style={{ maxWidth: 650, margin: "12vh auto", textAlign: "center", display: "grid", gap: 8 }}>
          <Sparkles size={34} style={{ margin: "auto" }}/><h2 style={{ margin: 0 }}>Bạn muốn làm gì với MR0C AI?</h2><p className="muted">Hỏi đáp, phân tích lỗi, hỗ trợ code và tài liệu dự án MR0C.</p>
        </div>}
        {messages.map((m, i) => <article key={m.id || i} style={{ display: "grid", gridTemplateColumns: "32px 1fr", gap: 10, maxWidth: 850, width: "100%", margin: "0 auto" }}>
          <div style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center", background: m.role === "user" ? "var(--panel3)" : "rgba(124,58,237,.18)" }}>{m.role === "user" ? "U" : <Sparkles size={15}/>}</div>
          <div style={{ padding: "10px 13px", border: "1px solid var(--line)", borderRadius: 12, background: "var(--panel)", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6 }}>{m.content || (sending && i === messages.length - 1 ? "Đang suy nghĩ..." : "")}</div>
        </article>)}
        <div ref={bottomRef}/>
      </div>
      <form onSubmit={sendMessage} style={{ width: "min(850px, calc(100% - 28px))", margin: "0 auto 18px", display: "grid", gridTemplateColumns: "1fr auto", gap: 8, padding: 8, border: "1px solid var(--line)", borderRadius: 14, background: "var(--panel)" }}>
        <textarea rows={2} value={input} onChange={e => setInput(e.target.value)} placeholder={agents.length ? "Nhắn tin cho MR0C AI..." : "AI chưa được kích hoạt"} disabled={!agents.length || sending} style={{ border: 0, resize: "vertical", background: "transparent", boxShadow: "none" }}/>
        <button className="primary" type="submit" disabled={!input.trim() || sending || !agents.length} style={{ alignSelf: "end" }}><Send size={16}/> Gửi</button>
      </form>
    </section>
    <style jsx>{`@media(max-width:720px){main{grid-template-columns:1fr!important}aside{border-right:0!important;border-bottom:1px solid var(--line);max-height:240px;overflow:auto}section{min-height:calc(100vh - 240px)!important}section>div{padding:16px!important}}`}</style>
  </main>;
}
