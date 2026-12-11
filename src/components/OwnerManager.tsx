"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Owner = {
  user_id: string; username: string; display_name: string; ssh_fingerprint: string;
  delegated_permissions: string[]; active: boolean; created_at: string;
};
const permissions = [["keys.view","Xem License Key"],["keys.manage","Tạo / sửa License Key"],["products.view","Xem sản phẩm"],["products.manage","Quản lý sản phẩm"],["devices.view","Xem thiết bị"],["devices.manage","Quản lý thiết bị"],["getkey.view","Xem link GetKey"],["getkey.manage","Quản lý GetKey"],["shortlinks.view","Xem Shortlink"],["shortlinks.manage","Quản lý Shortlink"],["support.manage","Đội ngũ Support"],["news.manage","Bảng tin MR0C"],["customers.view","Xem khách hàng"],["reports.view","Xem báo cáo"]];
const panel: React.CSSProperties = { border:"1px solid var(--line)", borderRadius:12, padding:16, background:"var(--panel)", display:"grid", gap:12 };
const field: React.CSSProperties = { width:"100%", padding:"10px 12px", borderRadius:8, border:"1px solid var(--line2)", background:"var(--bg2)", color:"var(--text)" };
const button: React.CSSProperties = { border:0, borderRadius:8, padding:"9px 13px", background:"var(--blue2)", color:"#fff", fontWeight:700, cursor:"pointer" };

export default function OwnerManager() {
  const [owners,setOwners]=useState<Owner[]>([]);
  const [ownerGrants,setOwnerGrants]=useState<Record<string,string[]>>({});
  const [username,setUsername]=useState("");
  const [displayName,setDisplayName]=useState("");
  const [publicKey,setPublicKey]=useState("");
  const [grants,setGrants]=useState<string[]>(["chat.use","products.view"]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [editId,setEditId]=useState("");
  const [replacementKey,setReplacementKey]=useState("");
  const keyFileInput = useRef<HTMLInputElement>(null);
  const [importedKeyFiles,setImportedKeyFiles]=useState("");
  async function importKeyFiles(fileList: FileList | null) {
    const files=Array.from(fileList||[]);
    if(!files.length)return;
    setNotice("");
    try {
      if(files.length>2)throw new Error("Chỉ chọn một cặp file .txt và .pub cho mỗi lần nhập.");
      if(files.some(file=>!/\\.(txt|pub)$/i.test(file.name)))throw new Error("Chỉ nhận file .txt và .pub do SSH Key Manager xuất.");
      const entries=await Promise.all(files.map(async file=>({file,text:await file.text()})));
      if(entries.some(entry=>/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i.test(entry.text))) {
        throw new Error("File chứa private key. Vì an toàn, chỉ nhập file public key .pub hoặc file thông tin .txt.");
      }
      const txt=entries.find(entry=>/\\.txt$/i.test(entry.file.name));
      const pub=entries.find(entry=>/\\.pub$/i.test(entry.file.name));
      if(txt&&pub) {
        const txtBase=txt.file.name.replace(/\\.txt$/i,"").toLowerCase();
        const pubBase=pub.file.name.replace(/\\.pub$/i,"").toLowerCase();
        if(txtBase!==pubBase)throw new Error("Tên file .txt và .pub không trùng nhau. Hãy chọn đúng một cặp file cùng tên.");
      }
      const extractPublicKey=(source:string)=>{
        for(const line of source.split(/\\r?\\n/)) {
          const match=line.match(/(?:^|:\\s*)(ssh-ed25519\\s+[A-Za-z0-9+/]+={0,3}(?:\\s+[^\\r\\n]*)?)/);
          if(match?.[1])return match[1].trim();
        }
        return "";
      };
      const fromPub=pub?extractPublicKey(pub.text):"";
      const fromTxt=txt?extractPublicKey(txt.text):"";
      if(fromPub&&fromTxt&&fromPub.split(/\\s+/).slice(0,2).join(" ")!==fromTxt.split(/\\s+/).slice(0,2).join(" ")) {
        throw new Error("Public key trong hai file không khớp nhau. Hãy kiểm tra lại cặp file đã chọn.");
      }
      const key=fromPub||fromTxt;
      if(!key)throw new Error("Không tìm thấy dòng ssh-ed25519 trong file đã chọn.");
      setPublicKey(key);
      setImportedKeyFiles(files.map(file=>file.name).join(" + "));
      setNotice("Đã đọc public key từ file. Chỉ public key được điền vào biểu mẫu; file không được tải lên.");
    } catch(error) {
      setNotice(error instanceof Error?error.message:"Không đọc được file SSH.");
    }
  }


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
      await request("/api/owners",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,display_name:displayName,ssh_public_key:publicKey,delegated_permissions:grants})});
      setUsername("");setDisplayName("");setPublicKey("");setGrants(["chat.use","products.view"]);
      setNotice("Đã tạo Owner. Hãy gửi username và hướng dẫn tạo SSH key phụ cho người được cấp.");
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
    <div style={panel}>
      <h2 style={{margin:0}}>Quản lý Owner</h2>
      <p style={{margin:0,color:"var(--text2)"}}>Mỗi Owner có một SSH key phụ độc lập. Private key thuộc về Owner và không nhập vào trang quản lý; chỉ đăng ký public key tại đây.</p>
      <label>Username Owner<input style={field} value={username} onChange={e=>setUsername(e.target.value)} placeholder="owner_01" autoComplete="off"/></label>
      <label>Tên hiển thị<input style={field} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Tên Owner"/></label>
      <div style={{display:"grid",gap:7}}>
        <label style={{fontWeight:600}}>Nhập SSH key từ file</label>
        <input ref={keyFileInput} type="file" accept=".txt,.pub,text/plain" multiple style={{display:"none"}} onChange={e=>{void importKeyFiles(e.currentTarget.files);e.currentTarget.value="";}}/>
        <button type="button" style={{...button,justifySelf:"start"}} onClick={()=>keyFileInput.current?.click()}>Chọn file .txt / .pub</button>
        <small style={{color:"var(--text2)"}}>{importedKeyFiles||"Chọn file .pub hoặc cặp .txt + .pub cùng tên trong Download/SSHKEY-MROCMANAGER/PUBLIC-INFO."}</small>
      </div>
      <label>SSH Public Key (ssh-ed25519)<textarea style={field} rows={3} value={publicKey} onChange={e=>setPublicKey(e.target.value)} placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA... owner"/></label>
      <div><b>Quyền Owner được phép giao cho Modder</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8,marginTop:8}}>
        {permissions.map(([id,label])=><label key={id} style={{display:"flex",gap:8,alignItems:"center",fontSize:13}}><input type="checkbox" checked={grants.includes(id)} onChange={e=>setGrants(current=>e.target.checked?[...current,id]:current.filter(x=>x!==id))}/>{label}</label>)}
      </div></div>
      <button style={button} disabled={busy||!username.trim()||!displayName.trim()||!publicKey.trim()} onClick={()=>void createOwner()}>{busy?"Đang xử lý...":"Tạo tài khoản Owner"}</button>
      {notice&&<p role="status" style={{margin:0}}>{notice}</p>}
    </div>
    <div style={panel}>
      <h3 style={{margin:0}}>Danh sách Owner ({owners.length})</h3>
      {owners.map(owner=><article key={owner.user_id} style={{borderTop:"1px solid var(--line)",paddingTop:12,display:"grid",gap:8}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
          <div><b>{owner.display_name}</b><div style={{color:"var(--text2)",fontSize:13}}>@{owner.username} · {owner.active?"Đang hoạt động":"Đã khóa"}</div><code style={{fontSize:12,overflowWrap:"anywhere"}}>{owner.ssh_fingerprint}</code></div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"start"}}>
            <button style={button} disabled={busy} onClick={()=>void patch(owner,{active:!owner.active})}>{owner.active?"Khóa":"Mở khóa"}</button>
            <button style={{...button,background:"#a33"}} disabled={busy} onClick={()=>void remove(owner)}>Xóa</button>
          </div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:7}}>{permissions.map(([id,label])=><label key={id} style={{display:"flex",gap:7,alignItems:"center",fontSize:12}}><input type="checkbox" checked={(ownerGrants[owner.user_id]||owner.delegated_permissions||[]).includes(id)} onChange={e=>setOwnerGrants(current=>({...current,[owner.user_id]:e.target.checked?[...(current[owner.user_id]||owner.delegated_permissions||[]),id]:(current[owner.user_id]||owner.delegated_permissions||[]).filter(x=>x!==id)}))}/>{label}</label>)}</div>
        <button style={{...button,justifySelf:"start"}} disabled={busy} onClick={()=>void patch(owner,{delegated_permissions:ownerGrants[owner.user_id]||owner.delegated_permissions})}>Lưu quyền Owner</button>
        {editId===owner.user_id?<div style={{display:"grid",gap:7}}>
          <textarea style={field} rows={3} value={replacementKey} onChange={e=>setReplacementKey(e.target.value)} placeholder="SSH public key mới"/>
          <div style={{display:"flex",gap:7}}><button style={button} disabled={busy||!replacementKey.trim()} onClick={()=>void patch(owner,{ssh_public_key:replacementKey}).then(()=>{setEditId("");setReplacementKey("");})}>Lưu SSH key mới</button><button style={{...button,background:"var(--panel2)",color:"var(--text)"}} onClick={()=>setEditId("")}>Hủy</button></div>
        </div>:<button style={{...button,justifySelf:"start",background:"var(--panel2)",color:"var(--text)"}} onClick={()=>{setEditId(owner.user_id);setReplacementKey("");}}>Thay SSH public key</button>}
      </article>)}
      {!owners.length&&<p style={{color:"var(--text2)"}}>Chưa có Owner nào.</p>}
    </div>
  </section>;
}
