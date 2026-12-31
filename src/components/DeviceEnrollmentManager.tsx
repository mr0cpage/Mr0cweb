"use client";
import {useCallback,useEffect,useState} from "react";
type Row={id:string;code_hint:string;status:string;created_at:string;expires_at:string;claimed_role:string|null;claimed_email:string|null;claimed_username:string|null;claimed_at:string|null};
const btn:React.CSSProperties={border:0,borderRadius:8,padding:"8px 12px",background:"var(--blue2)",color:"#fff",fontWeight:700,cursor:"pointer"};
export default function DeviceEnrollmentManager(){
 const [rows,setRows]=useState<Row[]>([]),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await fetch("/api/device-enrollments");const d=await r.json();if(!r.ok)throw new Error(d.error||"Không tải được mã.");setRows(d.codes||[]);},[]);
 useEffect(()=>{void load().catch(e=>setNotice(e.message));},[load]);
 async function act(id:string,action:"approve"|"reject"|"revoke"){setBusy(true);setNotice("");try{const r=await fetch("/api/device-enrollments",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Cập nhật thất bại.");setNotice("Đã cập nhật mã thiết bị.");await load();}catch(e){setNotice(e instanceof Error?e.message:"Lỗi.");}finally{setBusy(false);}}
 return <section style={{border:"1px solid var(--line)",borderRadius:12,padding:16,background:"var(--panel)",display:"grid",gap:12}}>
  <div><h3 style={{margin:0}}>Duyệt mã thiết bị gửi qua Zalo</h3><p style={{margin:"6px 0 0",color:"var(--text2)",fontSize:13}}>Người dùng tự gửi mã cho bạn. Chỉ duyệt mã bạn đã nhận và xác minh qua Zalo.</p></div>
  {notice&&<p role="status" style={{margin:0}}>{notice}</p>}
  {rows.map(row=><article key={row.id} style={{borderTop:"1px solid var(--line)",paddingTop:10,display:"grid",gap:7}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>MR0C-••••{row.code_hint}</b><b>{row.status==="pending"?"Chờ duyệt":row.status==="approved"?"Đã duyệt":row.status==="claimed"?"Đã đăng ký":row.status==="rejected"?"Từ chối":"Đã thu hồi"}</b></div>
   <small style={{color:"var(--text2)"}}>Tạo: {new Date(row.created_at).toLocaleString("vi-VN")} · Hết hạn: {new Date(row.expires_at).toLocaleString("vi-VN")}</small>
   {row.claimed_email&&<small>{row.claimed_role==="owner"?"Owner: "+(row.claimed_username||""):"Server Owner"} · {row.claimed_email}</small>}
   {row.status==="pending"&&<div style={{display:"flex",gap:8}}><button style={btn} disabled={busy} onClick={()=>void act(row.id,"approve")}>Duyệt</button><button style={{...btn,background:"#a33"}} disabled={busy} onClick={()=>void act(row.id,"reject")}>Từ chối</button></div>}
   {(row.status==="approved"||row.status==="claimed")&&<button style={{...btn,background:"#a33",justifySelf:"start"}} disabled={busy} onClick={()=>void act(row.id,"revoke")}>Thu hồi mã</button>}
  </article>)}
  {!rows.length&&<p style={{color:"var(--text2)"}}>Chưa có mã thiết bị nào.</p>}
 </section>;
}
