"use client";
import DeviceEnrollmentManager from "@/components/DeviceEnrollmentManager";

import { useCallback, useEffect, useState } from "react";

type Owner = {
  user_id: string; username: string; display_name: string; auth_email: string | null;
  delegated_permissions: string[]; active: boolean; created_at: string;
};
const permissions = [["keys.view","Xem License Key"],["keys.manage","Tạo / sửa License Key"],["products.view","Xem sản phẩm"],["products.manage","Quản lý sản phẩm"],["devices.view","Xem thiết bị"],["devices.manage","Quản lý thiết bị"],["getkey.view","Xem link GetKey"],["getkey.manage","Quản lý GetKey"],["shortlinks.view","Xem Shortlink"],["shortlinks.manage","Quản lý Shortlink"],["support.manage","Xem / quản lý ticket"],["support.chat","Chat và trả lời ticket"],["support.delete","Xóa vĩnh viễn ticket"],["news.manage","Bảng tin MR0C"],["customers.view","Xem khách hàng"],["reports.view","Xem báo cáo"]];
const panel: React.CSSProperties = { border:"1px solid var(--line)", borderRadius:12, padding:16, background:"var(--panel)", display:"grid", gap:12 };
const field: React.CSSProperties = { width:"100%", padding:"10px 12px", borderRadius:8, border:"1px solid var(--line2)", background:"var(--bg2)", color:"var(--text)" };
const button: React.CSSProperties = { border:0, borderRadius:8, padding:"9px 13px", background:"var(--blue2)", color:"#fff", fontWeight:700, cursor:"pointer" };

export default function OwnerManager() {
  const [owners,setOwners]=useState<Owner[]>([]);
  const [ownerGrants,setOwnerGrants]=useState<Record<string,string[]>>({});
  const [username,setUsername]=useState("");
  const [displayName,setDisplayName]=useState("");
  const [authEmail,setAuthEmail]=useState("");
  const [ownerPassword,setOwnerPassword]=useState("");
  const [passwordEditId,setPasswordEditId]=useState("");
  const [replacementPassword,setReplacementPassword]=useState("");
  const [grants,setGrants]=useState<string[]>(["chat.use","products.view"]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [editId,setEditId]=useState("");
  const [replacementEmail,setReplacementEmail]=useState("");

  const request=useCallback(async(url:string,init?:RequestInit)=>{
    const response=await fetch(url,init);
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Yêu cầu thất bại.");
    return data;
  },[]);
  const load=useCallback(async()=>{
    try{const data=await request("/api/owners");setOwners(data.owners||[]);setOwnerGrants(Object.fromEntries((data.owners||[]).map((o:Owner)=>[o.user_id,o.delegated_permissions||[]])));}
    catch(error){setNotice(error instanceof Error?error.message:"Không tải được danh sách Owner.");}
  },[request]);
  useEffect(()=>{void load();},[load]);

  async function createOwner(){
    setBusy(true);setNotice("");
    try{
      await request("/api/owners",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,display_name:displayName,auth_email:authEmail,password:ownerPassword,delegated_permissions:grants})});
      setUsername("");setDisplayName("");setAuthEmail("");setOwnerPassword("");setGrants(["chat.use","products.view"]);
      setNotice("Đã tạo Owner. Gmail được dùng để xác minh thiết bị; Owner có thể đăng nhập bằng Gmail và mật khẩu đã đặt.");
      await load();
    }catch(error){setNotice(error instanceof Error?error.message:"Không tạo được Owner.");}
    finally{setBusy(false);}
  }
  async function patch(owner:Owner,body:Record<string,unknown>){
    setBusy(true);setNotice("");
    try{await request("/api/owners",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_id:owner.user_id,...body})});setNotice("Đã cập nhật Owner.");await load();}
    catch(error){setNotice(error instanceof Error?error.message:"Cập nhật thất bại.");}
    finally{setBusy(false);}
  }
  async function remove(owner:Owner){
    if(!confirm("Xóa Owner "+owner.display_name+"? Các Modder thuộc Owner này sẽ được chuyển về trạng thái chưa gán Owner."))return;
    setBusy(true);
    try{await request("/api/owners?user_id="+encodeURIComponent(owner.user_id),{method:"DELETE"});setNotice("Đã xóa Owner.");await load();}
    catch(error){setNotice(error instanceof Error?error.message:"Không xóa được Owner.");}
    finally{setBusy(false);}
  }
  return <section style={{display:"grid",gap:14}}>
    <DeviceEnrollmentManager />
    <div style={panel}>
      <h2 style={{margin:0}}>Quản lý Owner</h2>
      <p style={{margin:0,color:"var(--text2)"}}>Mỗi Owner được gắn với một Gmail đã xác minh. Termux chỉ gửi mã đến đúng Gmail đã đăng ký.</p>
      <label>Username Owner<input style={field} value={username} onChange={e=>setUsername(e.target.value)} placeholder="owner_01" autoComplete="off"/></label>
      <label>Tên hiển thị<input style={field} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Tên Owner"/></label>
      <label>Gmail nhận mã xác minh<input type="email" style={field} value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="owner@gmail.com" autoComplete="email"/></label>
      <label>Mật khẩu đăng nhập Owner<input type="password" style={field} value={ownerPassword} onChange={e=>setOwnerPassword(e.target.value)} placeholder="Ít nhất 8 ký tự" autoComplete="new-password"/></label>
      <div><b>Quyền Owner được phép giao cho Modder</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8,marginTop:8}}>
        {permissions.map(([id,label])=><label key={id} style={{display:"flex",gap:8,alignItems:"center",fontSize:13}}><input type="checkbox" checked={grants.includes(id)} onChange={e=>setGrants(current=>e.target.checked?[...current,id]:current.filter(x=>x!==id))}/>{label}</label>)}
      </div></div>
      <button style={button} disabled={busy||!username.trim()||!displayName.trim()||!authEmail.trim()||ownerPassword.length<8} onClick={()=>void createOwner()}>{busy?"Đang xử lý...":"Tạo tài khoản Owner"}</button>
      {notice&&<p role="status" style={{margin:0}}>{notice}</p>}
    </div>
    <div style={panel}>
      <h3 style={{margin:0}}>Danh sách Owner ({owners.length})</h3>
      {owners.map(owner=><article key={owner.user_id} style={{borderTop:"1px solid var(--line)",paddingTop:12,display:"grid",gap:8}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
          <div><b>{owner.display_name}</b><div style={{color:"var(--text2)",fontSize:13}}>@{owner.username} · {owner.active?"Đang hoạt động":"Đã khóa"}</div><div style={{color:"var(--text2)",fontSize:12}}>{owner.auth_email||"Chưa cài Gmail"}</div></div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"start"}}>
            <button style={button} disabled={busy} onClick={()=>void patch(owner,{active:!owner.active})}>{owner.active?"Khóa":"Mở khóa"}</button>
            <button style={{...button,background:"#a33"}} disabled={busy} onClick={()=>void remove(owner)}>Xóa</button>
          </div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:7}}>{permissions.map(([id,label])=><label key={id} style={{display:"flex",gap:7,alignItems:"center",fontSize:12}}><input type="checkbox" checked={(ownerGrants[owner.user_id]||owner.delegated_permissions||[]).includes(id)} onChange={e=>setOwnerGrants(current=>({...current,[owner.user_id]:e.target.checked?[...(current[owner.user_id]||owner.delegated_permissions||[]),id]:(current[owner.user_id]||owner.delegated_permissions||[]).filter(x=>x!==id)}))}/>{label}</label>)}</div>
        <button style={{...button,justifySelf:"start"}} disabled={busy} onClick={()=>void patch(owner,{delegated_permissions:ownerGrants[owner.user_id]||owner.delegated_permissions})}>Lưu quyền Owner</button>
        <button style={{...button,justifySelf:"start",background:"var(--panel2)",color:"var(--text)"}} disabled={busy} onClick={()=>{setPasswordEditId(owner.user_id);setReplacementPassword("");}}>Đặt lại mật khẩu đăng nhập</button>
        {editId===owner.user_id?<div style={{display:"grid",gap:7}}>
          <input type="email" style={field} value={replacementEmail} onChange={e=>setReplacementEmail(e.target.value)} placeholder="Gmail mới"/>
          <div style={{display:"flex",gap:7}}><button style={button} disabled={busy||!replacementEmail.trim()} onClick={()=>void patch(owner,{auth_email:replacementEmail}).then(()=>{setEditId("");setReplacementEmail("");})}>Lưu Gmail</button><button style={{...button,background:"var(--panel2)",color:"var(--text)"}} onClick={()=>setEditId("")}>Hủy</button></div>
        </div>:<button style={{...button,justifySelf:"start",background:"var(--panel2)",color:"var(--text)"}} onClick={()=>{setEditId(owner.user_id);setReplacementEmail(owner.auth_email||"");}}>Đổi Gmail xác minh</button>}
      </article>)}
      {!owners.length&&<p style={{color:"var(--text2)"}}>Chưa có Owner nào.</p>}
      {passwordEditId&&<div style={{...panel,marginTop:8}}><b>Đặt mật khẩu mới cho Owner</b><input type="password" style={field} value={replacementPassword} onChange={e=>setReplacementPassword(e.target.value)} placeholder="Mật khẩu mới (ít nhất 8 ký tự)" autoComplete="new-password"/><div style={{display:"flex",gap:7,flexWrap:"wrap"}}><button style={button} disabled={busy||replacementPassword.length<8} onClick={async()=>{const target=owners.find(x=>x.user_id===passwordEditId);if(target){await patch(target,{password:replacementPassword});setPasswordEditId("");setReplacementPassword("");}}}>Lưu mật khẩu mới</button><button style={{...button,background:"var(--panel2)",color:"var(--text)"}} onClick={()=>{setPasswordEditId("");setReplacementPassword("");}}>Hủy</button></div></div>}
    </div>
  </section>;
}
