"use client";
import { useCallback, useEffect, useState } from "react";
import { Send, ImagePlus, Pin, Pencil, Trash2, Users, Shield, Plus, Check, BarChart3, X, Save, RefreshCw } from "lucide-react";

type Mode = "chat" | "accounts";
type Member = {user_id:string;username:string;admin_tag:string;display_name:string;avatar_url:string|null};
type Poll = {id:string;question:string;created_by:string|null;options:{id:string;label:string}[];votes:{option_id:string;user_id:string|null}[]};
type Message = {id:string;sender_user_id:string|null;sender_name:string;sender_tag:string;content:string;attachment_url:string|null;is_pinned:boolean;edited_at:string|null;revoked_at:string|null;created_at:string;poll:Poll|null};
type Account = Member & {permissions:string[];assigned_product_ids:string[];owner_id?:string|null;active:boolean;created_at:string};
type ProductOption = {product_id:string;name:string;license_count?:number};
const permissions = [
 ["keys.view","Xem License"],["keys.manage","Tạo / sửa / xóa License"],
 ["devices.view","Xem thiết bị"],["devices.manage","Quản lý / thu hồi thiết bị"],
 ["products.view","Xem sản phẩm"],["products.manage","Quản lý sản phẩm"],
 ["getkey.view","Xem kho GetKey"],["getkey.manage","Quản lý kho GetKey"],
 ["shortlinks.view","Xem Shortlink"],["shortlinks.manage","Tạo Shortlink"],
 ["support.manage","Xem và xử lý Ticket Support"],["news.manage","Đăng và quản lý Bảng tin MR0C"],
 ["chat.moderate","Điều hành nhóm nội bộ"],["customers.view","Xem khách hàng"],["reports.view","Xem báo cáo"]
] as const;
const panel:React.CSSProperties={background:"linear-gradient(155deg,#111d30 0%,#0c1524 100%)",border:"1px solid #2a3b56",borderRadius:18,padding:16,boxShadow:"0 16px 42px rgba(0,0,0,.22)"};
const field:React.CSSProperties={width:"100%",background:"#0b1422",border:"1px solid #30425f",borderRadius:11,padding:"12px 14px",color:"#edf2ff",outline:"none"};
const btn:React.CSSProperties={display:"inline-flex",alignItems:"center",justifyContent:"center",gap:7,border:"1px solid #586fe0",borderRadius:10,padding:"10px 14px",background:"linear-gradient(110deg,#6377ed,#3d59c7)",color:"#fff",fontWeight:700,cursor:"pointer",boxShadow:"0 7px 20px rgba(64,87,195,.22)"};
const secondary:React.CSSProperties={...btn,background:"#17243a",border:"1px solid #30425f",color:"#c9d5ea",boxShadow:"none"};
const labelStyle:React.CSSProperties={display:"grid",gap:6,fontSize:12,color:"var(--text2)"};

export default function InternalHub({mode,initialProfileOpen=false}:{mode:Mode;initialProfileOpen?:boolean}){
 const [messages,setMessages]=useState<Message[]>([]);
 const [members,setMembers]=useState<Member[]>([]);
 const [self,setSelf]=useState<Member|null>(null);
 const [isOwner,setIsOwner]=useState(false);
 const [myPermissions,setMyPermissions]=useState<string[]>([]);
 const [text,setText]=useState("");
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [pollQuestion,setPollQuestion]=useState("");
 const [pollOptions,setPollOptions]=useState("Có\nKhông");
 const [showPoll,setShowPoll]=useState(false);
 const [accounts,setAccounts]=useState<Account[]>([]);
 const [owners,setOwners]=useState<{user_id:string;username:string;display_name:string}[]>([]);
 const [availablePermissions,setAvailablePermissions]=useState<string[]>([]);
 const [products,setProducts]=useState<ProductOption[]>([]);
 const [newAccount,setNewAccount]=useState({username:"",admin_tag:"",display_name:"",password:"",avatar_url:"",permissions:["chat.use","keys.view","devices.view","products.view"] as string[],assigned_product_ids:[] as string[],owner_id:""});
 const [editing,setEditing]=useState<Record<string,Partial<Account>&{password?:string}>>({});
 const [profile,setProfile]=useState({admin_tag:"",display_name:"",avatar_url:""});
 const [showProfile,setShowProfile]=useState(initialProfileOpen);
 const canModerate=isOwner||myPermissions.includes("chat.moderate");

 const request=useCallback(async(url:string,init?:RequestInit)=>{const res=await fetch(url,init);const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||"Yêu cầu thất bại.");return data;},[]);
 const refresh=useCallback(async()=>{
  try{
   const data=await request("/api/internal");
   const next:Message[]=data.messages||[];
   setMessages(next);
   setMembers(data.members||[]);setSelf(data.self||null);setIsOwner(data.role==="owner");setMyPermissions(data.permissions||[]);
   if(data.self)setProfile({admin_tag:data.self.admin_tag,display_name:data.self.display_name,avatar_url:data.self.avatar_url||""});
  }catch(e){setNotice(e instanceof Error?e.message:"Không tải được nhóm chat.");}
 },[request]);
 useEffect(()=>{if(mode!=="chat")return;void refresh();const timer=setInterval(()=>void refresh(),6000);return()=>clearInterval(timer);},[mode,refresh]);
 const loadAccounts=useCallback(async()=>{try{const data=await request("/api/subadmins");setAccounts(data.accounts||[]);setAvailablePermissions(data.availablePermissions||[]);const access=await request("/api/internal/access");setIsOwner(access.isOwner===true);if(access.isOwner){const ownerData=await request("/api/owners");setOwners(ownerData.owners||[]);}else{setOwners([]);}}catch(e){setNotice(e instanceof Error?e.message:"Không tải được tài khoản.");}},[request]);
 useEffect(()=>{if(mode==="accounts"){void loadAccounts();void request("/api/products").then(d=>setProducts(d.products||[])).catch(()=>setProducts([]));}},[mode,loadAccounts,request]);

 async function send(){
  if(!text.trim()&&!file)return;
  setBusy(true);setNotice("");
  try{
   let attachment_path="";
   if(file){const form=new FormData();form.append("file",file);const uploaded=await request("/api/internal",{method:"POST",body:form});attachment_path=uploaded.path;}
   await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"send",content:text,attachment_path})});
   setText("");setFile(null);await refresh();
  }catch(e){setNotice(e instanceof Error?e.message:"Gửi tin nhắn thất bại.");}
  finally{setBusy(false);}
 }
 async function messageAction(action:string,m:Message){
  try{
   if(action==="edit"){const content=window.prompt("Chỉnh sửa tin nhắn:",m.content);if(content===null)return;await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,id:m.id,content})});}
   else if(action==="revoke"){if(!window.confirm("Thu hồi tin nhắn này?"))return;await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,id:m.id})});}
   else await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"pin",id:m.id,pinned:!m.is_pinned})});
   await refresh();
  }catch(e){setNotice(e instanceof Error?e.message:"Không thực hiện được.");}
 }
 async function createPoll(){
  const options=pollOptions.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  try{await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"poll",question:pollQuestion,options})});setPollQuestion("");setPollOptions("Có\nKhông");setShowPoll(false);await refresh();}
  catch(e){setNotice(e instanceof Error?e.message:"Tạo bình chọn thất bại.");}
 }
 async function vote(poll:Poll,option_id:string){
  try{await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"vote",poll_id:poll.id,option_id})});await refresh();}
  catch(e){setNotice(e instanceof Error?e.message:"Bình chọn thất bại.");}
 }
 async function deletePoll(poll:Poll){
  if(!window.confirm("Xóa bình chọn này?"))return;
  try{await request("/api/internal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"delete-poll",poll_id:poll.id})});await refresh();}
  catch(e){setNotice(e instanceof Error?e.message:"Không xóa được bình chọn.");}
 }
 async function createAccount(){
  setBusy(true);setNotice("");
  try{await request("/api/subadmins",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"create",...newAccount})});setNewAccount({username:"",admin_tag:"",display_name:"",password:"",avatar_url:"",permissions:["chat.use","keys.view","devices.view","products.view"],assigned_product_ids:[],owner_id:""});setNotice("Đã tạo tài khoản Modder.");await loadAccounts();}
  catch(e){setNotice(e instanceof Error?e.message:"Tạo tài khoản thất bại.");}
  finally{setBusy(false);}
 }
 async function saveAccount(a:Account){
  const patch=editing[a.user_id]||{};
  try{await request("/api/subadmins",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_id:a.user_id,...patch})});setEditing(v=>{const n={...v};delete n[a.user_id];return n;});setNotice("Đã lưu tài khoản.");await loadAccounts();}
  catch(e){setNotice(e instanceof Error?e.message:"Lưu tài khoản thất bại.");}
 }
 async function removeAccount(a:Account){
  if(!window.confirm("Xóa vĩnh viễn tài khoản "+a.display_name+"? Không thể khôi phục tài khoản. Tin nhắn và bình chọn cũ vẫn được giữ lại."))return;
  try{await request("/api/subadmins?user_id="+encodeURIComponent(a.user_id),{method:"DELETE"});setNotice("Đã xóa tài khoản.");await loadAccounts();}
  catch(e){setNotice(e instanceof Error?e.message:"Xóa tài khoản thất bại.");}
 }
 function patchAccount(a:Account,patch:Partial<Account>&{password?:string}){setEditing(v=>({...v,[a.user_id]:{...(v[a.user_id]||{}),...patch}}));}
 async function saveProfile(){
  try{await request("/api/internal/profile",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(profile)});setShowProfile(false);await refresh();setNotice("Đã cập nhật hồ sơ.");}
  catch(e){setNotice(e instanceof Error?e.message:"Cập nhật hồ sơ thất bại.");}
 }
 function insertTag(tag:string){setText(v=>(v? v+" ":"")+"@"+tag+" ");}

 if(mode==="accounts")return <section style={{display:"grid",gap:14}}>
  <div style={{...panel,display:"flex",alignItems:"center",gap:10}}><Shield size={20}/><div><b>Quản lý Modder</b><div style={{fontSize:12,color:"var(--muted)"}}>Chủ server quản lý toàn bộ Modder; Owner chỉ quản lý Modder thuộc tài khoản của mình và chỉ được cấp quyền đã được Chủ server cho phép.</div></div></div>
  {notice&&<div role="status" style={panel}>{notice}</div>}
  <div style={{...panel,display:"grid",gap:12}}>
   <h3 style={{margin:0}}>Tạo tài khoản Modder</h3>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10}}>
    <label style={labelStyle}>Tên đăng nhập<input style={field} value={newAccount.username} onChange={e=>setNewAccount(v=>({...v,username:e.target.value}))} placeholder="vd: moderator01"/></label>
    <label style={labelStyle}>ID tài khoản / tag<input style={field} value={newAccount.admin_tag} onChange={e=>setNewAccount(v=>({...v,admin_tag:e.target.value}))} placeholder="vd: MOD01"/></label>
    <label style={labelStyle}>Tên hiển thị<input style={field} value={newAccount.display_name} onChange={e=>setNewAccount(v=>({...v,display_name:e.target.value}))} placeholder="Tên quản trị"/></label>
    <label style={labelStyle}>Mật khẩu ban đầu<input style={field} type="password" value={newAccount.password} onChange={e=>setNewAccount(v=>({...v,password:e.target.value}))} placeholder="Ít nhất 10 ký tự"/></label>
    <label style={labelStyle}>URL Avatar (HTTPS)<input style={field} value={newAccount.avatar_url} onChange={e=>setNewAccount(v=>({...v,avatar_url:e.target.value}))} placeholder="https://..."/></label>
    {isOwner&&<label style={labelStyle}>Gán cho Owner<select style={field} value={newAccount.owner_id} onChange={e=>setNewAccount(v=>({...v,owner_id:e.target.value}))}><option value="">Không gán Owner</option>{owners.map(o=><option key={o.user_id} value={o.user_id}>{o.display_name} (@{o.username})</option>)}</select></label>}
   </div>
   <div style={{display:"grid",gap:8}}><b style={{fontSize:13}}>Quyền được cấp</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:8}}>
    {permissions.filter(([id])=>availablePermissions.includes(id)).map(([id,name])=><label key={id} style={{display:"flex",gap:8,alignItems:"center",fontSize:13}}><input type="checkbox" checked={newAccount.permissions.includes(id)} onChange={e=>setNewAccount(v=>({...v,permissions:e.target.checked?[...v.permissions,id]:v.permissions.filter(x=>x!==id)}))}/>{name}</label>)}
   </div></div>
   <div style={{display:"grid",gap:8}}><b style={{fontSize:13}}>Sản phẩm được giao</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8}}>{products.map(p=><label key={p.product_id} style={{display:"flex",gap:8,alignItems:"center",fontSize:13}}><input type="checkbox" checked={newAccount.assigned_product_ids.includes(p.product_id)} onChange={e=>setNewAccount(v=>({...v,assigned_product_ids:e.target.checked?[...v.assigned_product_ids,p.product_id]:v.assigned_product_ids.filter(x=>x!==p.product_id)}))}/>{p.name} <small style={{color:"var(--muted)"}}>({p.product_id})</small></label>)}</div>{!products.length&&<small style={{color:"var(--muted)"}}>Chưa tải được danh sách sản phẩm.</small>}</div>
   <div><button style={btn} disabled={busy||!newAccount.username||!newAccount.admin_tag||!newAccount.display_name||!newAccount.password} onClick={()=>void createAccount()}><Plus size={16}/> Tạo tài khoản</button></div>
  </div>
  <div style={{display:"grid",gap:12}}>
   <h3 style={{margin:0}}>Tài khoản hiện có ({accounts.length})</h3>
   {accounts.map(a=>{const v={...a,...editing[a.user_id]};return <div key={a.user_id} style={{...panel,display:"grid",gap:10}}>
    <div style={{display:"flex",alignItems:"center",gap:10}}>{v.avatar_url?<img src={v.avatar_url} alt="" style={{width:40,height:40,borderRadius:"50%",objectFit:"cover"}}/>:<div style={{width:40,height:40,borderRadius:"50%",background:"var(--panel2)",display:"grid",placeItems:"center"}}><Users size={18}/></div>}<div style={{flex:1}}><b>{v.display_name}</b><div style={{fontSize:12,color:"var(--muted)"}}>@{v.admin_tag} · {v.username}</div></div><span style={{fontSize:12,color:v.active?"#16a34a":"#dc2626"}}>{v.active?"Đang hoạt động":"Đã khóa"}</span></div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:8}}>
     <label style={labelStyle}>Tên đăng nhập<input style={field} value={v.username} onChange={e=>patchAccount(a,{username:e.target.value})}/></label>
     <label style={labelStyle}>ID tài khoản<input style={field} value={v.admin_tag} onChange={e=>patchAccount(a,{admin_tag:e.target.value})}/></label>
     <label style={labelStyle}>Tên<input style={field} value={v.display_name} onChange={e=>patchAccount(a,{display_name:e.target.value})}/></label>
     <label style={labelStyle}>Avatar URL<input style={field} value={v.avatar_url||""} onChange={e=>patchAccount(a,{avatar_url:e.target.value||null})}/></label>
     <label style={labelStyle}>Đổi mật khẩu<input style={field} type="password" placeholder="Để trống nếu giữ nguyên" value={v.password||""} onChange={e=>patchAccount(a,{password:e.target.value})}/></label>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:8}}>{permissions.filter(([id])=>availablePermissions.includes(id)).map(([id,name])=><label key={id} style={{display:"flex",alignItems:"center",gap:8,fontSize:12}}><input type="checkbox" checked={(v.permissions||[]).includes(id)} onChange={e=>patchAccount(a,{permissions:e.target.checked?[...(v.permissions||[]),id]:(v.permissions||[]).filter(x=>x!==id)})}/>{name}</label>)}</div>
    {isOwner&&<label style={labelStyle}>Owner phụ trách<select style={field} value={v.owner_id||""} onChange={e=>patchAccount(a,{owner_id:e.target.value||null})}><option value="">Không gán Owner</option>{owners.map(o=><option key={o.user_id} value={o.user_id}>{o.display_name} (@{o.username})</option>)}</select></label>}
    <div style={{display:"grid",gap:7}}><b style={{fontSize:12}}>Sản phẩm được giao ({(v.assigned_product_ids||[]).length})</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:7}}>{products.map(p=><label key={p.product_id} style={{display:"flex",gap:7,alignItems:"center",fontSize:12}}><input type="checkbox" checked={(v.assigned_product_ids||[]).includes(p.product_id)} onChange={e=>patchAccount(a,{assigned_product_ids:e.target.checked?[...(v.assigned_product_ids||[]),p.product_id]:(v.assigned_product_ids||[]).filter(x=>x!==p.product_id)})}/>{p.name} <small style={{color:"var(--muted)"}}>({p.license_count||0} key)</small></label>)}</div></div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={btn} onClick={()=>void saveAccount(a)}><Save size={15}/> Lưu thay đổi</button><button style={secondary} onClick={()=>patchAccount(a,{active:!v.active})}>{v.active?"Đánh dấu khóa":"Mở lại"}</button><button style={{...secondary,color:"#dc2626"}} onClick={()=>void removeAccount(a)}><Trash2 size={15}/> Thu hồi tài khoản</button></div>
   </div>})}
   {!accounts.length&&<div style={panel}>Chưa có quản trị phụ nào.</div>}
  </div>
 </section>;

 return <section className="mroc-ai-internal-chat" style={{display:"grid",gap:14,color:"#edf2ff"}}>
  <div style={{...panel,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
   <div><b>Nhóm nội bộ MR0C</b><div style={{fontSize:12,color:"var(--muted)"}}>Phòng chat riêng của Chủ server và quản trị phụ.</div></div>
   <div style={{display:"flex",gap:7}}><button style={secondary} onClick={()=>setShowProfile(v=>!v)}>Hồ sơ của tôi</button><button style={secondary} onClick={()=>void refresh()}><RefreshCw size={15}/> Làm mới</button></div>
  </div>
  {showProfile&&<div style={{...panel,display:"grid",gap:8}}><b>Chỉnh sửa hồ sơ</b>{self?.admin_tag!=="OWNER"&&<label style={labelStyle}>ID / Tag<input style={field} value={profile.admin_tag} onChange={e=>setProfile(v=>({...v,admin_tag:e.target.value}))}/></label>}<label style={labelStyle}>Tên hiển thị<input style={field} value={profile.display_name} onChange={e=>setProfile(v=>({...v,display_name:e.target.value}))}/></label><label style={labelStyle}>Avatar URL<input style={field} value={profile.avatar_url} onChange={e=>setProfile(v=>({...v,avatar_url:e.target.value}))} placeholder="https://..."/></label><button style={btn} onClick={()=>void saveProfile()}><Save size={15}/> Lưu hồ sơ</button></div>}
  {notice&&<div role="status" style={panel}>{notice}</div>}
  <div style={{...panel,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><b style={{fontSize:13}}>Tag nhanh:</b><button style={secondary} onClick={()=>insertTag("everyone")}>@everyone</button>{members.map(m=><button key={m.user_id} style={secondary} onClick={()=>insertTag(m.admin_tag)}>@{m.admin_tag}</button>)}</div>
  <div className="mroc-ai-chat-room" style={{...panel,display:"grid",gap:14,minHeight:420}}>
   {messages.filter(m=>m.is_pinned&&!m.revoked_at).map(m=><div key={"pin"+m.id} style={{padding:10,borderRadius:10,background:"var(--bg2)",border:"1px solid var(--line2)"}}><b><Pin size={13}/> Đã ghim · {m.sender_name}</b><div>{m.content}</div></div>)}
   <div style={{display:"grid",gap:10,maxHeight:560,overflowY:"auto"}}>
    {messages.map(m=><div key={m.id} style={{display:"grid",gridTemplateColumns:"36px minmax(0,1fr)",gap:9,alignItems:"start"}}>
     <div style={{width:34,height:34,borderRadius:"50%",overflow:"hidden",background:"var(--panel2)",display:"grid",placeItems:"center"}}>{members.find(x=>x.user_id===m.sender_user_id)?.avatar_url?<img src={members.find(x=>x.user_id===m.sender_user_id)?.avatar_url||""} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<Users size={16}/>}</div>
     <div style={{minWidth:0}}>
      <div style={{display:"flex",gap:7,alignItems:"baseline",flexWrap:"wrap"}}><b>{m.sender_name}</b><span style={{fontSize:11,color:"var(--muted)"}}>@{m.sender_tag} · {new Date(m.created_at).toLocaleString("vi-VN")}</span>{m.edited_at&&<span style={{fontSize:10,color:"var(--muted)"}}>(đã chỉnh sửa)</span>}{m.is_pinned&&<Pin size={12}/>}</div>
      <div style={{background:"var(--bg2)",border:"1px solid var(--line)",borderRadius:10,padding:10,marginTop:4,overflowWrap:"anywhere"}}>
       {m.revoked_at?<i style={{color:"var(--muted)"}}>Tin nhắn đã được thu hồi</i>:<>{m.content&&<div style={{whiteSpace:"pre-wrap"}}>{m.content.split(/(@[A-Za-z0-9_-]+)/g).map((part,i)=>part.startsWith("@")?<b key={i} style={{color:"var(--blue)"}}>{part}</b>:part)}</div>}{m.attachment_url&&<a href={m.attachment_url} target="_blank" rel="noreferrer"><img src={m.attachment_url} alt="Ảnh đính kèm" style={{maxWidth:"min(100%,360px)",maxHeight:300,objectFit:"contain",borderRadius:8,marginTop:8}}/></a>}</>}
       {m.poll&&!m.revoked_at&&<div style={{display:"grid",gap:8,marginTop:8}}><b><BarChart3 size={15}/> {m.poll.question}</b>{m.poll.options.map(o=>{const votes=m.poll!.votes.filter(v=>v.option_id===o.id).length;const total=m.poll!.votes.length;return <button key={o.id} style={{...secondary,justifyContent:"space-between",textAlign:"left"}} onClick={()=>void vote(m.poll!,o.id)}><span>{o.label}</span><span>{votes} · {total?Math.round(votes/total*100):0}%</span></button>})}<small style={{color:"var(--muted)"}}>{m.poll.votes.length} lượt bình chọn</small>{(isOwner||m.poll.created_by===self?.user_id)&&<button style={{...secondary,color:"#dc2626"}} onClick={()=>void deletePoll(m.poll!)}>Xóa bình chọn</button>}</div>}
      {!m.revoked_at&&(m.sender_user_id===self?.user_id||isOwner||canModerate)&&<div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:7}}>{(m.sender_user_id===self?.user_id||isOwner)&&!m.poll&&<button style={secondary} onClick={()=>void messageAction("edit",m)}><Pencil size={12}/> Sửa</button>}{(m.sender_user_id===self?.user_id||isOwner)&&<button style={secondary} onClick={()=>void messageAction("revoke",m)}><Trash2 size={12}/> Thu hồi</button>}{canModerate&&<button style={secondary} onClick={()=>void messageAction("pin",m)}><Pin size={12}/>{m.is_pinned?"Bỏ ghim":"Ghim"}</button>}</div>}
      </div>
     </div>
    </div>)}
    {!messages.length&&<div style={{textAlign:"center",padding:35,color:"var(--muted)"}}>Chưa có tin nhắn. Hãy gửi lời chào đầu tiên.</div>}
   </div>
   <div style={{display:"grid",gap:8,borderTop:"1px solid var(--line)",paddingTop:12}}>
    {file&&<div style={{fontSize:12}}>Ảnh đã chọn: {file.name} <button style={secondary} onClick={()=>setFile(null)}><X size={12}/> Bỏ</button></div>}
    <textarea style={{...field,minHeight:76,resize:"vertical"}} value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void send();}}} placeholder="Nhập tin nhắn... Dùng @ID hoặc @everyone"/>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
     <label style={{...secondary,cursor:"pointer"}}><ImagePlus size={15}/> Gửi ảnh<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
     <button style={secondary} onClick={()=>setShowPoll(v=>!v)}><BarChart3 size={15}/> Tạo bình chọn</button>
     <button style={{...btn,marginLeft:"auto"}} disabled={busy||(!text.trim()&&!file)} onClick={()=>void send()}><Send size={15}/> Gửi</button>
    </div>
    {showPoll&&<div style={{display:"grid",gap:8,padding:10,border:"1px solid var(--line)",borderRadius:10}}><input style={field} value={pollQuestion} onChange={e=>setPollQuestion(e.target.value)} placeholder="Câu hỏi bình chọn"/><textarea style={field} value={pollOptions} onChange={e=>setPollOptions(e.target.value)} placeholder="Mỗi lựa chọn một dòng"/><button style={btn} onClick={()=>void createPoll()}><Check size={15}/> Đăng bình chọn</button></div>}
    <small style={{color:"var(--muted)"}}>Enter để gửi · Shift+Enter xuống dòng · Ảnh tối đa 5 MB.</small>
   </div>
  </div>
 </section>;
}
