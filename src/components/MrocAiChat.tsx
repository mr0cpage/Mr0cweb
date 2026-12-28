"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Agent = { id: string; name: string; description: string; agent_key: string };
type Conversation = { id: string; title: string; agent_id: string };
type Message = { id: string; role: string; content: string };

export default function MrocAiChat() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [agentId, setAgentId] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [aiDisabled, setAiDisabled] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [setupMessage, setSetupMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const response = await fetch("/api/ai?view=conversations");
    const data = await response.json();
    if (response.ok) setConversations(data.conversations || []);
  }, []);

  const loadMessages = useCallback(async (id: string) => {
    if (!id) {
      setMessages([]);
      return;
    }
    const response = await fetch("/api/ai?view=messages&conversation_id=" + encodeURIComponent(id));
    const data = await response.json();
    if (response.ok) setMessages(data.messages || []);
    else setError(data.error || "Không thể tải tin nhắn.");
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/ai?view=agents");
        const data = await response.json();
        if (!active) return;
        if (!response.ok) throw new Error(data.error || "Không thể tải danh sách Agent.");
        setAiDisabled(!data.ai_enabled);
        setChatReady(!!data.chat_ready);
        setSetupMessage(data.setup_message || "AI chưa sẵn sàng.");
        setAgents(data.agents || []);
        if (data.agents?.[0]) setAgentId(data.agents[0].id);
        await loadConversations();
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Đã xảy ra lỗi.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadConversations]);

  useEffect(() => { void loadMessages(conversationId); }, [conversationId, loadMessages]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy || !agentId || aiDisabled) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "chat", agent_id: agentId, conversation_id: conversationId || undefined, message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gửi tin nhắn thất bại.");
      setDraft("");
      setConversationId(data.conversation_id);
      await Promise.all([loadMessages(data.conversation_id), loadConversations()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể gửi tin nhắn.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteConversation(id: string) {
    if (!window.confirm("Bạn có chắc muốn xóa cuộc trò chuyện này?")) return;
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete-conversation", conversation_id: id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể xóa cuộc trò chuyện.");
      if (conversationId === id) {
        setConversationId("");
        setMessages([]);
      }
      await loadConversations();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đã xảy ra lỗi.");
    }
  }

  const activeAgent = agents.find((agent) => agent.id === agentId);

  return (
    <main className="workspace">
      <div className="ambient ambientOne" />
      <div className="ambient ambientTwo" />
      <div className="shell">
        <header className="topbar">
          <a className="brand" href="/" aria-label="MR0C Manager">
            <span className="brandMark">M</span>
            <span><strong>MR0C</strong><small>ECOSYSTEM</small></span>
          </a>
          <div className="topActions">
            <span className="secure"><i /> AI WORKSPACE</span>
            <a className="backLink" href="/">← Quản lý SV Key</a>
          </div>
        </header>

        <section className="hero">
          <div>
            <div className="eyebrow"><span className="spark">✦</span> INTELLIGENCE, CONNECTED</div>
            <h1>MR0C <span>AI Chat</span></h1>
            <p>Không gian làm việc AI tập trung. Chọn Agent và bắt đầu cuộc trò chuyện của bạn.</p>
          </div>
          <div className="heroOrb" aria-hidden="true"><span>✳</span></div>
        </section>

        {error && <div className="alert" role="alert"><span>!</span>{error}<button onClick={() => setError("")} aria-label="Đóng thông báo">×</button></div>}
        {aiDisabled && (
          <div className="notice">
            <div><strong>MR0C AI hiện đang tắt</strong><p>Chủ Server cần bật AI trong Control Center.</p></div>
            <a href="/super-owner/ai-control">Mở AI Control Center ↗</a>
          </div>
        )}
        {!loading && !aiDisabled && !chatReady && (
          <div className="notice">
            <div><strong>AI Agent chưa thể nhận tin nhắn</strong><p>{setupMessage}</p></div>
            <a href="/super-owner/ai-control">Cấu hình AI ↗</a>
          </div>
        )}

        <div className="layout">
          <aside className="sidebar">
            <div className="sideHeading"><span>WORKSPACE</span><span className="sideDot" /></div>
            <button className="newChat" onClick={() => { setConversationId(""); setMessages([]); setError(""); }}>
              <span>＋</span> Cuộc trò chuyện mới
            </button>

            <div className="sectionLabel">AGENTS CỦA BẠN</div>
            {loading ? <div className="skeleton"><i /><i /><i /></div> : agents.length ? (
              <div className="agentList">
                {agents.map((agent, index) => (
                  <button key={agent.id} className={agentId === agent.id ? "agent active" : "agent"} onClick={() => { setAgentId(agent.id); setConversationId(""); setMessages([]); }}>
                    <span className="agentIcon">{["✧", "⌘", "◈", "✳"][index % 4]}</span>
                    <span className="agentCopy"><strong>{agent.name}</strong><small>{agent.description || "MR0C AI Agent"}</small></span>
                    {agentId === agent.id && <span className="selectedMark">✓</span>}
                  </button>
                ))}
              </div>
            ) : <p className="muted emptySide">Chưa có Agent được bật cho tài khoản này.</p>}

            <div className="historyHeading"><span>LỊCH SỬ CHAT</span><span>{conversations.length}</span></div>
            <div className="historyList">
              {conversations.map((conversation) => (
                <div className={conversationId === conversation.id ? "historyRow chosen" : "historyRow"} key={conversation.id}>
                  <button className="historyTitle" onClick={() => { setConversationId(conversation.id); if (conversation.agent_id) setAgentId(conversation.agent_id); }}>
                    <span>▤</span><span>{conversation.title || "Cuộc trò chuyện mới"}</span>
                  </button>
                  <button className="deleteChat" onClick={() => void deleteConversation(conversation.id)} aria-label="Xóa cuộc trò chuyện">×</button>
                </div>
              ))}
              {!loading && conversations.length === 0 && <p className="muted historyEmpty">Các cuộc trò chuyện của bạn sẽ xuất hiện tại đây.</p>}
            </div>
            <div className="sideFoot"><span className="avatar">M</span><span><strong>MR0C AI</strong><small>Private workspace</small></span><span className="lock">⌑</span></div>
          </aside>

          <section className="chatPanel">
            <div className="chatHeader">
              <div className="currentAgentIcon">✧</div>
              <div className="currentAgent"><strong>{activeAgent?.name || "Chọn một Agent"}</strong><small>{activeAgent?.description || "Chọn Agent được cấp quyền để bắt đầu"}</small></div>
              <span className="connection"><i /> {chatReady ? "READY" : "SETUP REQUIRED"}</span>
            </div>

            <div className="messages">
              {!messages.length && !busy ? (
                <div className="welcome">
                  <div className="welcomeIcon">✦</div>
                  <div className="welcomeTag">YOUR AI WORKSPACE</div>
                  <h2>Bạn muốn bắt đầu<br /><span>với điều gì?</span></h2>
                  <p>Đặt câu hỏi, phân tích vấn đề hoặc cùng MR0C AI phát triển ý tưởng của bạn.</p>
                  <div className="suggestions">
                    {["Giải thích một lỗi kỹ thuật", "Phân tích cấu trúc dự án", "Lên kế hoạch tính năng mới"].map((suggestion) => (
                      <button key={suggestion} onClick={() => setDraft(suggestion)} disabled={!agentId || aiDisabled || !chatReady}>{suggestion}<span>↗</span></button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="messageStack">
                  {messages.map((message) => (
                    <article key={message.id} className={message.role === "user" ? "message userMessage" : "message aiMessage"}>
                      <div className="messageAvatar">{message.role === "user" ? "U" : "✦"}</div>
                      <div className="messageBody"><div className="messageName">{message.role === "user" ? "Bạn" : "MR0C AI"}</div><div className="messageText">{message.content}</div></div>
                    </article>
                  ))}
                  {busy && <div className="typing"><span /><span /><span /> MR0C AI đang xử lý…</div>}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            <form className="composer" onSubmit={sendMessage}>
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={12000} disabled={aiDisabled || busy || !agentId || !chatReady} placeholder="Nhắn tin cho MR0C AI..." onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
              <div className="composerBottom"><span>Enter để gửi · Shift + Enter để xuống dòng</span><button type="submit" disabled={aiDisabled || busy || !agentId || !chatReady || !draft.trim()}>{busy ? "Đang gửi…" : "Gửi tin nhắn"} <span>↑</span></button></div>
            </form>
            <div className="disclaimer">MR0C AI có thể tạo ra thông tin chưa chính xác. Hãy kiểm tra lại các nội dung quan trọng.</div>
          </section>
        </div>
        <footer className="footer">MR0C ECOSYSTEM <span>•</span> AI WORKSPACE</footer>
      </div>

      <style jsx>{`
        .workspace{min-height:100vh;background:#080c15;color:#edf2ff;padding:0 24px 26px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;position:relative;overflow:hidden}
        .ambient{position:absolute;pointer-events:none;border-radius:999px;filter:blur(90px);opacity:.15}.ambientOne{width:380px;height:380px;background:#5265e8;top:90px;left:-180px}.ambientTwo{width:420px;height:420px;background:#08a6a0;right:-220px;top:330px;opacity:.09}
        .shell{max-width:1420px;margin:0 auto;position:relative;z-index:1}.topbar{height:76px;border-bottom:1px solid #1d293b;display:flex;align-items:center;justify-content:space-between}.brand{display:flex;align-items:center;gap:11px;color:#f5f7ff;text-decoration:none}.brandMark{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(135deg,#6578ff,#27c5bb);font-size:20px;font-weight:900;box-shadow:0 7px 24px #4e65d844}.brand strong{display:block;font-size:14px;letter-spacing:2px}.brand small{display:block;color:#74829b;font-size:9px;letter-spacing:2px;margin-top:2px}.topActions{display:flex;align-items:center;gap:22px}.secure{font-size:10px;letter-spacing:1.5px;color:#9aa9c2}.secure i,.connection i,.sideDot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#35d6a0;margin-right:8px;box-shadow:0 0 12px #35d6a077}.backLink{font-size:12px;color:#aab7cf;text-decoration:none}.backLink:hover{color:#fff}
        .hero{display:flex;justify-content:space-between;align-items:center;padding:36px 8px 30px}.eyebrow,.welcomeTag{font-size:10px;letter-spacing:2px;color:#8d9bb8;font-weight:700}.spark{color:#7d8cff;margin-right:8px}.hero h1{font-size:clamp(28px,4vw,42px);letter-spacing:-1.7px;margin:10px 0 7px;font-weight:800}.hero h1 span{background:linear-gradient(90deg,#8b9aff,#55d5ca);background-clip:text;-webkit-background-clip:text;color:transparent}.hero p{color:#8997af;font-size:13px;margin:0}.heroOrb{width:76px;height:76px;border-radius:24px;background:linear-gradient(145deg,#1c2b4a,#102b36);border:1px solid #35476b;display:grid;place-items:center;color:#9aa9ff;font-size:35px;box-shadow:0 12px 40px #0005,inset 0 0 30px #6376ff18;transform:rotate(8deg)}
        .alert,.notice{border:1px solid #70404a;background:#291a24;border-radius:12px;padding:12px 16px;margin-bottom:14px;color:#ffdce2;font-size:13px;display:flex;align-items:center;gap:10px}.alert>span{background:#a33f55;border-radius:50%;width:20px;height:20px;text-align:center;line-height:20px}.alert button{margin-left:auto;background:none;border:0;color:inherit;font-size:20px;cursor:pointer}.notice{justify-content:space-between;border-color:#66522e;background:#282315;color:#f5dfaa}.notice p{margin:4px 0 0;color:#c4b68f}.notice a{color:#f5d27d;text-decoration:none;white-space:nowrap}
        .layout{display:grid;grid-template-columns:290px minmax(0,1fr);gap:16px;align-items:stretch}.sidebar,.chatPanel{background:linear-gradient(160deg,#101a2aee,#0c1421f5);border:1px solid #24334a;border-radius:18px;box-shadow:0 18px 60px #0003}.sidebar{padding:18px;min-height:690px;display:flex;flex-direction:column}.sideHeading,.historyHeading{display:flex;justify-content:space-between;align-items:center;font-size:9px;letter-spacing:1.7px;color:#7888a3;font-weight:800}.newChat{margin:18px 0 25px;border:1px solid #5266d9;background:linear-gradient(110deg,#4c5fcb,#354aa9);border-radius:11px;padding:12px;color:#fff;font-weight:700;font-size:12px;text-align:left;cursor:pointer;box-shadow:0 8px 22px #3447b333}.newChat span{font-size:17px;margin-right:8px;vertical-align:-1px}.sectionLabel{font-size:9px;letter-spacing:1.5px;color:#71819b;font-weight:800;margin-bottom:10px}.agentList{display:grid;gap:6px}.agent{display:flex;align-items:center;gap:10px;width:100%;border:1px solid transparent;background:transparent;border-radius:10px;padding:10px 8px;text-align:left;color:#dfe7f8;cursor:pointer}.agent:hover,.agent.active{background:#19263a;border-color:#2c4160}.agentIcon{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:10px;background:#202f4a;color:#9eafff;font-size:17px}.agent.active .agentIcon{background:#35458b;color:#fff}.agentCopy{min-width:0;flex:1}.agentCopy strong,.agentCopy small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.agentCopy strong{font-size:12px}.agentCopy small{font-size:10px;color:#8190a9;margin-top:3px}.selectedMark{font-size:12px;color:#70d9c2}.muted{color:#74839d;font-size:11px;line-height:1.5}.emptySide{margin:0 0 18px}.historyHeading{margin-top:27px;padding-top:17px;border-top:1px solid #202d40}.historyHeading span:last-child{background:#1c2a40;padding:3px 8px;border-radius:20px;color:#a9b8d2}.historyList{margin-top:10px;display:grid;gap:3px}.historyRow{display:flex;align-items:center;border-radius:8px}.historyRow:hover,.historyRow.chosen{background:#19263a}.historyTitle{display:flex;align-items:center;gap:9px;min-width:0;flex:1;padding:9px 7px;border:0;background:none;color:#aab8cf;text-align:left;font-size:11px;cursor:pointer}.historyTitle span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.historyTitle span:first-child{color:#7386ad}.deleteChat{opacity:0;background:none;border:0;color:#e38b9a;font-size:18px;cursor:pointer;padding:4px 9px}.historyRow:hover .deleteChat{opacity:1}.historyEmpty{padding:0 7px}.sideFoot{margin-top:auto;padding-top:18px;border-top:1px solid #202d40;display:flex;align-items:center;gap:10px}.avatar{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:linear-gradient(135deg,#5368dc,#20a99e);font-weight:800}.sideFoot strong,.sideFoot small{display:block}.sideFoot strong{font-size:11px}.sideFoot small{font-size:9px;color:#7d8ca6;margin-top:3px}.lock{margin-left:auto;color:#7b8ca8}.skeleton{display:grid;gap:10px}.skeleton i{height:48px;border-radius:10px;background:linear-gradient(90deg,#182438,#22314a,#182438);background-size:200% 100%;animation:shine 1.5s infinite}@keyframes shine{to{background-position:-200% 0}}
        .chatPanel{min-height:690px;display:flex;flex-direction:column;overflow:hidden}.chatHeader{height:76px;padding:0 24px;display:flex;align-items:center;gap:12px;border-bottom:1px solid #202d40}.currentAgentIcon{width:38px;height:38px;display:grid;place-items:center;border-radius:12px;background:linear-gradient(140deg,#344b91,#176b70);color:#c5d1ff;font-size:20px}.currentAgent{min-width:0;flex:1}.currentAgent strong,.currentAgent small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.currentAgent strong{font-size:13px}.currentAgent small{font-size:10px;color:#8190a9;margin-top:4px}.connection{font-size:9px;letter-spacing:1px;color:#8fa2b9}.connection i{width:6px;height:6px;margin-right:5px}.messages{flex:1;min-height:470px;padding:26px;overflow-y:auto;display:flex;flex-direction:column}.welcome{max-width:520px;margin:auto;text-align:center;padding:30px 0}.welcomeIcon{width:58px;height:58px;border:1px solid #3a4e77;background:linear-gradient(145deg,#1d2d4c,#15353c);border-radius:18px;display:grid;place-items:center;margin:0 auto 20px;color:#aab6ff;font-size:27px;box-shadow:0 10px 40px #4b63d522}.welcomeTag{font-size:9px;color:#8292b1}.welcome h2{font-size:clamp(25px,3vw,34px);line-height:1.2;letter-spacing:-1px;margin:12px 0}.welcome h2 span{color:#8e9eff}.welcome p{font-size:12px;color:#8c9ab1;line-height:1.7;max-width:390px;margin:0 auto}.suggestions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:27px}.suggestions button{min-height:64px;display:flex;align-items:center;justify-content:space-between;gap:6px;text-align:left;background:#131f31;border:1px solid #2b3c57;border-radius:10px;padding:10px;color:#b9c7df;font-size:10px;cursor:pointer}.suggestions button:hover{border-color:#6679e9;background:#192744}.suggestions button span{color:#8f9eff}.messageStack{width:100%;max-width:850px;margin:0 auto;display:grid;gap:22px;align-content:start}.message{display:flex;gap:12px;max-width:100%}.userMessage{flex-direction:row-reverse}.messageAvatar{width:30px;height:30px;flex:none;border-radius:10px;display:grid;place-items:center;background:#263b60;color:#c4d0ff;font-size:12px;font-weight:800}.aiMessage .messageAvatar{background:linear-gradient(140deg,#344b91,#176b70)}.messageBody{max-width:86%;min-width:0}.userMessage .messageBody{text-align:right}.messageName{font-size:10px;color:#8798b5;margin:0 2px 6px}.messageText{display:inline-block;text-align:left;background:#152238;border:1px solid #263a56;border-radius:4px 14px 14px 14px;padding:12px 15px;color:#e1e9f8;font-size:13px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}.userMessage .messageText{background:#293b72;border-color:#40569c;border-radius:14px 4px 14px 14px}.typing{color:#8f9db5;font-size:11px;display:flex;align-items:center;gap:5px;padding-left:42px}.typing span{width:5px;height:5px;background:#8e9eff;border-radius:50%;animation:pulse 1s infinite}.typing span:nth-child(2){animation-delay:.15s}.typing span:nth-child(3){animation-delay:.3s}@keyframes pulse{50%{opacity:.25;transform:translateY(-3px)}}
        .composer{margin:0 22px;padding:13px 14px 11px;border:1px solid #344563;background:#101c2d;border-radius:14px;box-shadow:0 10px 35px #0002}.composer:focus-within{border-color:#7184ee;box-shadow:0 0 0 3px #6378e51a}.composer textarea{display:block;width:100%;resize:vertical;min-height:48px;max-height:180px;background:transparent;border:0;outline:0;color:#edf2ff;font:inherit;font-size:13px;line-height:1.6}.composer textarea::placeholder{color:#71819b}.composerBottom{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:8px}.composerBottom>span{font-size:9px;color:#7585a0}.composerBottom button{border:0;border-radius:9px;background:linear-gradient(110deg,#6377ed,#3d59c7);color:white;font-size:11px;font-weight:700;padding:10px 14px;cursor:pointer;box-shadow:0 5px 18px #4057c344}.composerBottom button:disabled{opacity:.45;cursor:not-allowed}.composerBottom button span{font-size:15px;margin-left:8px}.disclaimer{text-align:center;font-size:9px;color:#66758e;padding:13px 10px 17px}.footer{text-align:center;padding:22px 0 0;color:#62728d;font-size:9px;letter-spacing:2px}.footer span{padding:0 7px;color:#6e7fe4}
        @media(max-width:850px){.workspace{padding:0 14px 20px}.layout{grid-template-columns:1fr}.sidebar{min-height:0}.agentList{grid-template-columns:repeat(2,minmax(0,1fr))}.historyHeading{margin-top:16px}.historyList{max-height:150px;overflow:auto}.sideFoot{margin-top:18px}.chatPanel{min-height:620px}.messages{min-height:400px;padding:20px 14px}.suggestions{grid-template-columns:1fr}.suggestions button{min-height:42px}.hero{padding:28px 4px 22px}.heroOrb{width:58px;height:58px;border-radius:18px}.deleteChat{opacity:1}}
        @media(max-width:520px){.topbar{height:64px}.secure{display:none}.topActions{gap:0}.backLink{font-size:10px}.hero p{max-width:270px;line-height:1.6}.heroOrb{width:48px;height:48px;font-size:25px}.sidebar{padding:14px}.agentList{grid-template-columns:1fr}.chatHeader{padding:0 14px;height:68px}.connection{font-size:8px}.composer{margin:0 10px;padding:11px}.composerBottom>span{font-size:8px}.composerBottom button{padding:9px 11px}.disclaimer{font-size:8px}.messageBody{max-width:90%}}
      `}</style>
    </main>
  );
}
