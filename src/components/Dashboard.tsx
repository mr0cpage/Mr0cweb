"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { KeyRound, Plus, Search, ShieldCheck, LogOut, Copy, Trash2, Ban, CheckCircle2, RefreshCw, Smartphone, Clock3, Layers3 } from "lucide-react";

type License = { id:string; key:string; product:string; status:string; device_limit:number; expires_at:string|null; created_at:string; };
const fmt = (v:string|null) => v ? new Date(v).toLocaleString("vi-VN") : "Vĩnh viễn";
export default function Dashboard() {
  const supabase = useMemo(() => createClient(), []);
  const [session,setSession] = useState<any>(null);
  const [loading,setLoading] = useState(true);
  const [keys,setKeys] = useState<License[]>([]);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [query,setQuery] = useState("");
  const [showCreate,setShowCreate] = useState(false);
  const [days,setDays] = useState("30");
  const [deviceLimit,setDeviceLimit] = useState("1");
  const [product,setProduct] = useState("both");
  const [busy,setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({data}) => { setSession(data.session); setLoading(false); });
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,next) => { setSession(next); });
    return () => subscription.unsubscribe();
  },[supabase]);

  async function loadKeys() {
    const res = await fetch("/api/keys");
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Không tải được dữ liệu."); return; }
    setKeys(data.keys || []); setError("");
  }
  useEffect(() => { if(session) loadKeys(); },[session]);
  async function login(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const {error} = await supabase.auth.signInWithPassword({email,password});
    if(error) setError(error.message);
    setBusy(false);
  }
  async function logout() {
    await fetch("/api/auth/signout",{method:"POST"});
    await supabase.auth.signOut(); setKeys([]);
  }
  async function createKey(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const res = await fetch("/api/keys",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({days:days==="forever"?"forever":Number(days),device_limit:Number(deviceLimit),product})});
    const data = await res.json();
    if(!res.ok) setError(data.error || "Tạo Key thất bại.");
    else { setNotice("Đã tạo Key: "+data.key.key); setShowCreate(false); await loadKeys(); }
    setBusy(false);
  }
  async function toggle(item:License) {
    const res = await fetch("/api/keys",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.id,status:item.status==="active"?"revoked":"active"})});
    const data=await res.json(); if(!res.ok) setError(data.error); else await loadKeys();
  }
  async function remove(item:License) {
    if(!confirm("Xóa vĩnh viễn Key "+item.key+"?")) return;
    const res=await fetch("/api/keys?id="+encodeURIComponent(item.id),{method:"DELETE"});
    const data=await res.json(); if(!res.ok) setError(data.error); else {setNotice("Đã xóa Key."); await loadKeys();}
  }
  async function editLimit(item:License) {
    const value=prompt("Nhập giới hạn thiết bị (1–100):",String(item.device_limit));
    if(value===null) return;
    const res=await fetch("/api/keys/"+item.id,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({device_limit:Number(value)})});
    const data=await res.json(); if(!res.ok) setError(data.error); else await loadKeys();
  }
  async function renew(item:License) {
    const value=prompt("Gia hạn thêm bao nhiêu ngày? Nhập forever để đặt vĩnh viễn.","30");
    if(value===null) return;
    const res=await fetch("/api/keys/"+item.id,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({days:value==="forever"?"forever":Number(value)})});
    const data=await res.json(); if(!res.ok) setError(data.error); else {setNotice("Đã cập nhật hạn Key.");await loadKeys();}
  }
  const visible=keys.filter(k=>k.key.toLowerCase().includes(query.toLowerCase()));
  const active=keys.filter(k=>k.status==="active").length;
  if(loading) return <main className="center"><div className="loader"/>Đang tải...</main>;
  if(!session) return <main className="login-shell"><section className="login-card"><div className="brand-icon"><KeyRound/></div><p className="eyebrow">MR0C SECURITY</p><h1>License Manager</h1><p className="muted">Đăng nhập tài khoản quản trị để tiếp tục.</p><form onSubmit={login} className="stack"><label>Email Admin<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com" required/></label><label>Mật khẩu<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" required/></label>{error&&<p className="error">{error}</p>}<button className="primary full" disabled={busy}>{busy?"Đang đăng nhập...":"Đăng nhập Admin"}</button></form><p className="tiny muted">Chỉ tài khoản được cấp quyền admin mới truy cập được dữ liệu.</p></section></main>;
  return <main className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-icon small"><KeyRound/></div><div><b>MR0C</b><span>LICENSE MANAGER</span></div></div><div className="side-label">WORKSPACE</div><div className="nav active"><Layers3 size={17}/> License Keys</div><div className="side-bottom"><div className="secure"><ShieldCheck size={18}/><span>Admin secured<br/><small>Protected session</small></span></div><button className="logout" onClick={logout}><LogOut size={17}/> Đăng xuất</button></div></aside><section className="main"><header className="topbar"><div><p className="eyebrow">OVERVIEW / LICENSES</p><h1>Quản lý License Key</h1></div><div className="admin-pill"><span className="dot"/> Admin</div></header><div className="content"><div className="stats"><div className="stat"><div className="stat-icon"><KeyRound/></div><span>Tổng số Key</span><strong>{keys.length}</strong><small>Tất cả license</small></div><div className="stat"><div className="stat-icon green"><CheckCircle2/></div><span>Đang hoạt động</span><strong>{active}</strong><small>Key chưa bị khóa</small></div><div className="stat"><div className="stat-icon purple"><Smartphone/></div><span>Thiết bị tối đa</span><strong>{keys.reduce((a,k)=>a+k.device_limit,0)}</strong><small>Tổng giới hạn cấu hình</small></div></div>{error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}<div className="toolbar"><div><h2>License Keys</h2><p className="muted">Tạo và kiểm soát quyền sử dụng của từng Key.</p></div><button className="primary" onClick={()=>setShowCreate(!showCreate)}><Plus size={17}/> Tạo Key mới</button></div>{showCreate&&<form className="create-panel" onSubmit={createKey}><div className="panel-head"><h3>Tạo License Key</h3><button type="button" className="plain" onClick={()=>setShowCreate(false)}>Đóng</button></div><div className="form-grid"><label>Sản phẩm<select value={product} onChange={e=>setProduct(e.target.value)}><option value="both">Website + Extension</option><option value="website">Website</option><option value="extension">Extension Firefox</option></select></label><label>Thời hạn<select value={days} onChange={e=>setDays(e.target.value)}><option value="1">1 ngày</option><option value="7">7 ngày</option><option value="30">30 ngày</option><option value="90">90 ngày</option><option value="365">365 ngày</option><option value="forever">Vĩnh viễn</option></select></label><label>Giới hạn thiết bị<input type="number" min="1" max="100" value={deviceLimit} onChange={e=>setDeviceLimit(e.target.value)}/></label></div><button className="primary" disabled={busy}>{busy?"Đang tạo...":"Tạo Key"}</button></form>}<div className="table-card"><div className="table-tools"><div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm theo mã Key..."/></div><button className="icon-btn" onClick={loadKeys} title="Làm mới"><RefreshCw size={17}/></button></div><div className="table-wrap"><table><thead><tr><th>LICENSE KEY</th><th>SẢN PHẨM</th><th>THIẾT BỊ</th><th>HẾT HẠN</th><th>TRẠNG THÁI</th><th>THAO TÁC</th></tr></thead><tbody>{visible.map(item=><tr key={item.id}><td><div className="key-cell"><code>{item.key}</code><button className="copy" title="Sao chép" onClick={()=>{navigator.clipboard.writeText(item.key);setNotice("Đã sao chép Key.");}}><Copy size={14}/></button></div></td><td><span className="tag">{item.product==="both"?"Both":item.product==="website"?"Website":"Extension"}</span></td><td><button className="text-action" onClick={()=>editLimit(item)}>{item.device_limit} thiết bị</button></td><td><span className="date"><Clock3 size={13}/>{fmt(item.expires_at)}</span></td><td><span className={"status "+(item.status==="active"?"on":"off")}>{item.status==="active"?"Hoạt động":"Đã khóa"}</span></td><td><div className="actions"><button className="icon-btn" title={item.status==="active"?"Khóa Key":"Mở khóa Key"} onClick={()=>toggle(item)}>{item.status==="active"?<Ban size={15}/>:<CheckCircle2 size={15}/>}</button><button className="icon-btn" title="Gia hạn" onClick={()=>renew(item)}><Clock3 size={15}/></button><button className="icon-btn danger" title="Xóa" onClick={()=>remove(item)}><Trash2 size={15}/></button></div></td></tr>)}{visible.length===0&&<tr><td colSpan={6} className="empty">Chưa có Key nào. Hãy tạo Key đầu tiên.</td></tr>}</tbody></table></div><div className="table-foot">Hiển thị {visible.length} / {keys.length} Key · Dữ liệu lưu trên Supabase</div></div></div></section></main>;
}
