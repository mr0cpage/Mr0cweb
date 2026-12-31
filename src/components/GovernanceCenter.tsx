"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock3, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import SystemHealthScore from "@/components/SystemHealthScore";

type Role = "owner" | "manager_owner" | "subadmin";
type Approval = {
  id: string; action_type: string; summary: string; payload: Record<string, unknown>;
  status: string; requester_role: string | null; requester_name: string | null;
  request_note: string | null; rejection_reason: string | null; review_note: string | null;
  created_at: string; reviewed_at: string | null;
};
type ProductHealth = {
  id: string; product_id: string; name: string; current_version: string | null; is_active: boolean;
  health_check_url: string | null; health_status: "unknown" | "healthy" | "unhealthy";
  health_checked_at: string | null; health_http_status: number | null; health_last_error: string | null;
  latest_release: string | null; recent_errors: Array<{summary:string;created_at:string;severity:string}>;
};
type SecurityEvent = {id:string;event_type:string;severity:string;summary:string;created_at:string};
const panel: React.CSSProperties = {background:"var(--panel)",border:"1px solid var(--line)",borderRadius:14,padding:16,display:"grid",gap:10};
const field: React.CSSProperties = {width:"100%",background:"var(--bg2)",color:"var(--text)",border:"1px solid var(--line2)",borderRadius:9,padding:"10px 12px"};
const btn: React.CSSProperties = {background:"var(--panel2)",color:"var(--text)",border:"1px solid var(--line2)",borderRadius:9,padding:"9px 12px",fontWeight:700,cursor:"pointer"};
const primary: React.CSSProperties = {...btn,background:"var(--blue2)",color:"#fff"};
const fmt = (v:string|null|undefined) => v ? new Date(v).toLocaleString("vi-VN") : "Chưa có";
const statusLabel = (s:string) => s==="healthy"?"API hoạt động":s==="unhealthy"?"API lỗi":"Chưa kiểm tra";

export default function GovernanceCenter({role}:{role:Role}) {
  const isServerOwner = role==="owner";
  const [section,setSection] = useState<"security"|"approvals"|"products">("approvals");
  const [approvals,setApprovals] = useState<Approval[]>([]);
  const [products,setProducts] = useState<ProductHealth[]>([]);
  const [security,setSecurity] = useState<SecurityEvent[]>([]);
  const [actionType,setActionType] = useState("product.update");
  const [summary,setSummary] = useState("");
  const [target,setTarget] = useState("");
  const [requestNote,setRequestNote] = useState("");
  const [healthUrls,setHealthUrls] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  const call = useCallback(async (url:string, init?:RequestInit) => {
    const res = await fetch(url,{cache:"no-store",...init});
    const data = await res.json().catch(()=>({}));
    if(!res.ok) throw new Error(data.error || "Không thể tải dữ liệu.");
    return data;
  },[]);

  const load = useCallback(async () => {
    setError("");
    try {
      const [a,s,p] = await Promise.all([
        call("/api/governance?view=approvals"),
        call("/api/governance?view=security"),
        call("/api/governance?view=products")
      ]);
      setApprovals(a.rows||[]);
      setSecurity(s.rows||[]);
      setProducts(p.products||[]);
      setHealthUrls(Object.fromEntries((p.products||[]).map((x:ProductHealth)=>[x.product_id,x.health_check_url||""])));
    } catch(e) {
      setError(e instanceof Error?e.message:"Không tải được dữ liệu quản trị.");
    }
  },[call]);
  useEffect(()=>{void load();},[load]);

  async function submitRequest(e:React.FormEvent) {
    e.preventDefault();
    if(!summary.trim()) {setError("Nhập nội dung yêu cầu.");return;}
    setBusy(true);setError("");setNotice("");
    try {
      await call("/api/governance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        action:"request-approval",action_type:actionType,summary:summary.trim(),
        payload:{target:target.trim(),description:requestNote.trim()}
      })});
      setSummary("");setTarget("");setRequestNote("");
      setNotice("Đã gửi yêu cầu lên Server Owner.");
      await load();
    } catch(e) {setError(e instanceof Error?e.message:"Gửi yêu cầu thất bại.");}
    finally {setBusy(false);}
  }

  async function review(id:string,status:"approved"|"rejected") {
    const promptedReason = status==="rejected" ? window.prompt("Nhập lý do từ chối (bắt buộc):") : window.prompt("Ghi chú duyệt (có thể để trống):");
    const reason = promptedReason || "";
    if(status==="rejected" && !reason.trim()) {setError("Cần nhập lý do từ chối.");return;}
    setBusy(true);setError("");setNotice("");
    try {
      await call("/api/governance",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"review-approval",id,status,reason:reason.trim()})});
      setNotice(status==="approved"?"Đã duyệt yêu cầu. Thao tác thực tế vẫn cần được thực hiện riêng theo quy trình.":"Đã từ chối yêu cầu và lưu lý do.");
      await load();
    } catch(e) {setError(e instanceof Error?e.message:"Không thể xử lý yêu cầu.");}
    finally {setBusy(false);}
  }

  async function configureHealth(productId:string) {
    setBusy(true);setError("");setNotice("");
    try {
      await call("/api/governance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"configure-health",product_id:productId,health_check_url:healthUrls[productId]||""})});
      setNotice("Đã lưu địa chỉ kiểm tra API.");
      await load();
    } catch(e) {setError(e instanceof Error?e.message:"Không lưu được cấu hình.");}
    finally {setBusy(false);}
  }

  async function runHealth(productId:string) {
    setBusy(true);setError("");setNotice("");
    try {
      const data = await call("/api/governance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"run-health-check",product_id:productId})});
      setNotice(data.status==="healthy"?"API sản phẩm đang hoạt động.":"Đã ghi nhận lỗi API của sản phẩm.");
      await load();
    } catch(e) {setError(e instanceof Error?e.message:"Không kiểm tra được API.");}
    finally {setBusy(false);}
  }

  return <section style={{display:"grid",gap:14}}>
    <div style={{...panel,background:"radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.16),transparent 45%),var(--panel)",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap"}}>
      <div><small style={{letterSpacing:2,color:"var(--muted)",fontWeight:800}}>MR0C / GOVERNANCE</small><h2 style={{fontSize:24,margin:"6px 0"}}>Security & Operations Center</h2><p style={{margin:0,color:"var(--muted)",fontSize:13}}>Bảo mật · Duyệt thao tác · Sức khỏe sản phẩm</p></div>
      <button style={btn} onClick={()=>void load()}><RefreshCw size={14} style={{verticalAlign:"middle"}}/> Làm mới</button>
    </div>
    <SystemHealthScore />
    {error&&<div role="alert" style={{...panel,borderColor:"#b45353",color:"#fca5a5"}}>{error}</div>}
    {notice&&<div role="status" style={{...panel,borderColor:"#27835c",color:"#86efac"}}>{notice}</div>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      {([["approvals","Approval Workflow"],["security","Security Center"],["products","Product Health Monitor"]] as const).map(([id,label])=><button key={id} style={{...btn,background:section===id?"var(--blue2)":"var(--panel2)",color:section===id?"#fff":"var(--text)"}} onClick={()=>setSection(id)}>{label}</button>)}
    </div>

    {section==="approvals"&&<>
      {!isServerOwner&&<form onSubmit={submitRequest} style={panel}>
        <h3 style={{margin:0}}>Gửi yêu cầu lên Server Owner</h3>
        <p style={{margin:0,color:"var(--muted)",fontSize:13}}>Yêu cầu sẽ ở trạng thái chờ cho đến khi Server Owner xem xét. Gửi yêu cầu không tự thực hiện thao tác.</p>
        <label style={{display:"grid",gap:6,fontSize:13}}>Loại thao tác<select style={field} value={actionType} onChange={e=>setActionType(e.target.value)}>
          <option value="product.update">Cập nhật cấu hình sản phẩm</option><option value="product.disable">Tạm ngưng sản phẩm</option>
          <option value="license.revoke">Thu hồi License</option><option value="license.delete">Xóa License</option>
          <option value="device.ban">Khóa thiết bị</option><option value="maintenance.toggle">Bật / tắt bảo trì</option><option value="other">Thao tác khác</option>
        </select></label>
        <label style={{display:"grid",gap:6,fontSize:13}}>Nội dung yêu cầu<input style={field} value={summary} onChange={e=>setSummary(e.target.value)} maxLength={300} placeholder="Ví dụ: Xin phép tạm ngưng sản phẩm..." required/></label>
        <label style={{display:"grid",gap:6,fontSize:13}}>Đối tượng liên quan<input style={field} value={target} onChange={e=>setTarget(e.target.value)} maxLength={200} placeholder="Product ID, License ID hoặc mô tả đối tượng"/></label>
        <label style={{display:"grid",gap:6,fontSize:13}}>Lý do / thông tin chi tiết<textarea style={field} value={requestNote} onChange={e=>setRequestNote(e.target.value)} rows={3} maxLength={2000} placeholder="Mô tả lý do và kết quả mong muốn."/></label>
        <button style={primary} disabled={busy}> {busy?"Đang gửi...":"Gửi yêu cầu duyệt"} </button>
      </form>}
      <div style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}><h3 style={{margin:0}}>{isServerOwner?"Hộp thư yêu cầu duyệt":"Lịch sử yêu cầu của bạn"}</h3><span style={{color:"var(--muted)",fontSize:12}}>{approvals.filter(x=>x.status==="pending").length} đang chờ</span></div>
        {approvals.length===0&&<p style={{color:"var(--muted)"}}>Chưa có yêu cầu nào.</p>}
        {approvals.map(a=><article key={a.id} style={{borderTop:"1px solid var(--line)",paddingTop:12,display:"grid",gap:7}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>{a.summary}</b><strong style={{fontSize:12,color:a.status==="approved"?"#4ade80":a.status==="rejected"?"#f87171":"#fbbf24"}}>{a.status==="approved"?"Đã duyệt":a.status==="rejected"?"Đã từ chối":a.status==="pending"?"Chờ duyệt":a.status}</strong></div>
          <small style={{color:"var(--muted)"}}>{a.action_type} · {a.requester_name||"Owner"} · {fmt(a.created_at)}</small>
          {typeof a.payload?.target === "string" && <div style={{fontSize:13}}>Đối tượng: {a.payload.target}</div>}
          {a.request_note&&<div style={{fontSize:13,whiteSpace:"pre-wrap"}}>{a.request_note}</div>}
          {a.rejection_reason&&<div style={{fontSize:13,color:"#fca5a5"}}>Lý do từ chối: {a.rejection_reason}</div>}
          {a.review_note&&<div style={{fontSize:13,color:"var(--muted)"}}>Ghi chú duyệt: {a.review_note}</div>}
          {isServerOwner&&a.status==="pending"&&<div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={primary} disabled={busy} onClick={()=>void review(a.id,"approved")}><CheckCircle2 size={14} style={{verticalAlign:"middle"}}/> Duyệt</button><button style={{...btn,borderColor:"#a44",color:"#fca5a5"}} disabled={busy} onClick={()=>void review(a.id,"rejected")}><XCircle size={14} style={{verticalAlign:"middle"}}/> Từ chối</button></div>}
        </article>)}
      </div>
    </>}

    {section==="security"&&<div style={panel}>
      <div style={{display:"flex",alignItems:"center",gap:8}}><ShieldCheck/><h3 style={{margin:0}}>Nhật ký bảo mật</h3></div>
      <p style={{margin:0,color:"var(--muted)",fontSize:13}}>{isServerOwner?"Theo dõi sự kiện bảo mật trên toàn Manager.":"Chỉ hiển thị sự kiện bảo mật liên quan đến tài khoản của bạn."} Thông tin IP thô không được hiển thị tại đây.</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:8}}>
        <div style={{...panel,padding:10}}><small>Toàn bộ sự kiện</small><h3 style={{margin:"4px 0"}}>{security.length}</h3></div>
        <div style={{...panel,padding:10}}><small>Cảnh báo</small><h3 style={{margin:"4px 0"}}>{security.filter(x=>x.severity==="warning").length}</h3></div>
        <div style={{...panel,padding:10}}><small>Nghiêm trọng</small><h3 style={{margin:"4px 0"}}>{security.filter(x=>x.severity==="critical").length}</h3></div>
      </div>
      {security.length===0&&<p style={{color:"var(--muted)"}}>Chưa ghi nhận sự kiện.</p>}
      {security.map(s=><div key={s.id} style={{borderTop:"1px solid var(--line)",paddingTop:9,display:"flex",gap:10,alignItems:"flex-start"}}><span style={{color:s.severity==="critical"?"#f87171":s.severity==="warning"?"#fbbf24":"var(--blue)"}}><AlertTriangle size={17}/></span><div><b>{s.summary}</b><div style={{fontSize:12,color:"var(--muted)"}}>{s.event_type} · {s.severity} · {fmt(s.created_at)}</div></div></div>)}
    </div>}

    {section==="products"&&<div style={{display:"grid",gap:12}}>
      <div style={panel}><div style={{display:"flex",alignItems:"center",gap:8}}><Activity/><h3 style={{margin:0}}>Tình trạng từng sản phẩm</h3></div><p style={{margin:0,color:"var(--muted)",fontSize:13}}>API được kiểm tra qua HTTPS health endpoint do Server Owner cấu hình. Phiên bản lấy từ dữ liệu phát hành trong Manager.</p></div>
      {products.map(p=><article key={p.id} style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,flexWrap:"wrap"}}>
          <div><b style={{fontSize:17}}>{p.name}</b><div style={{fontSize:12,color:"var(--muted)"}}>{p.product_id}</div></div>
          <span style={{fontSize:12,fontWeight:800,color:p.health_status==="healthy"?"#4ade80":p.health_status==="unhealthy"?"#f87171":"#fbbf24"}}>{p.health_status==="healthy"?"● ":p.health_status==="unhealthy"?"● ":"○ "}{statusLabel(p.health_status)}</span>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:8}}>
          <div><small style={{color:"var(--muted)"}}>Phiên bản</small><div><b>{p.current_version||"Chưa khai báo"}</b>{p.latest_release&&<small> · Latest: {p.latest_release}</small>}</div></div>
          <div><small style={{color:"var(--muted)"}}>Kết nối Manager</small><div><b style={{color:p.is_active?"#4ade80":"#f87171"}}>{p.is_active?"Đang bật":"Đã tắt"}</b></div></div>
          <div><small style={{color:"var(--muted)"}}>Kiểm tra gần nhất</small><div>{fmt(p.health_checked_at)} {p.health_http_status?("· HTTP "+p.health_http_status):""}</div></div>
        </div>
        {p.health_last_error&&<div style={{padding:10,borderRadius:8,background:"rgba(180,60,60,.10)",color:"#fca5a5",fontSize:13}}>Lỗi gần nhất: {p.health_last_error}</div>}
        {isServerOwner&&<div style={{display:"grid",gap:8,borderTop:"1px solid var(--line)",paddingTop:10}}>
          <label style={{fontSize:12,color:"var(--muted)"}}>HTTPS Health URL</label><input style={field} value={healthUrls[p.product_id]||""} onChange={e=>setHealthUrls(v=>({...v,[p.product_id]:e.target.value}))} placeholder="https://api.example.com/health"/>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={btn} disabled={busy} onClick={()=>void configureHealth(p.product_id)}>Lưu endpoint</button><button style={primary} disabled={busy||!p.health_check_url} onClick={()=>void runHealth(p.product_id)}><RefreshCw size={14} style={{verticalAlign:"middle"}}/> Kiểm tra API</button></div>
        </div>}
        {p.recent_errors.length>0&&<div style={{borderTop:"1px solid var(--line)",paddingTop:8}}><b style={{fontSize:13}}>Lỗi gần đây</b>{p.recent_errors.slice(0,3).map((e,i)=><div key={i} style={{fontSize:12,color:"var(--muted)",marginTop:5}}>{fmt(e.created_at)} · {e.summary}</div>)}</div>}
      </article>)}
      {products.length===0&&<div style={panel}>Chưa có sản phẩm để theo dõi.</div>}
    </div>}
  </section>;
}
