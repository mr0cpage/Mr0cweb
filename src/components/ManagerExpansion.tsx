"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Users, ReceiptText, AlertTriangle, FlaskConical, FileText, Plus, Trash2, Code2, ScanSearch, PackageCheck, GitBranch } from "lucide-react";

type Row = Record<string, any>;
type Section = "customers"|"billing"|"incidents"|"experiments"|"pages"|"playground"|"quality"|"plans"|"dependencies";
const panel:React.CSSProperties={background:"var(--panel)",border:"1px solid var(--line)",borderRadius:14,padding:15,display:"grid",gap:10,minWidth:0};
const field:React.CSSProperties={width:"100%",padding:"10px 12px",borderRadius:9,border:"1px solid var(--line2)",background:"var(--bg2)",color:"var(--text)",minWidth:0};
const button:React.CSSProperties={padding:"9px 12px",borderRadius:9,border:"1px solid var(--line2)",background:"var(--panel2)",color:"var(--text)",fontWeight:700,cursor:"pointer"};
const primary:React.CSSProperties={...button,background:"var(--blue2)",color:"#fff",borderColor:"transparent"};
const sections:{id:Section;label:string;icon:any}[]=[
 {id:"customers",label:"Khách hàng",icon:Users},{id:"billing",label:"Sổ thanh toán",icon:ReceiptText},
 {id:"incidents",label:"Sự cố",icon:AlertTriangle},
 {id:"experiments",label:"Thử nghiệm",icon:FlaskConical},{id:"pages",label:"Trang nội dung",icon:FileText},
 {id:"playground",label:"API Playground",icon:Code2},{id:"quality",label:"Data Quality",icon:ScanSearch},
 {id:"plans",label:"Gói giá",icon:PackageCheck},{id:"dependencies",label:"Phụ thuộc sản phẩm",icon:GitBranch}
];
const fmt=(v:string|null|undefined)=>v?new Date(v).toLocaleString("vi-VN"):"—";
function ApiProbe({path}:{path:string}){const [result,setResult]=useState<{status:number;ms:number;body:string}|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");async function run(){setBusy(true);setError("");const start=performance.now();try{const r=await fetch(path,{method:"GET",cache:"no-store"});const raw=await r.text();let body=raw;try{body=JSON.stringify(JSON.parse(raw),null,2);}catch{}setResult({status:r.status,ms:Math.round(performance.now()-start),body:body.slice(0,3000)});}catch(e){setError(e instanceof Error?e.message:"Request failed");}finally{setBusy(false);}}return <article style={{borderTop:"1px solid var(--line)",paddingTop:10,display:"grid",gap:7}}><div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",flexWrap:"wrap"}}><code>{path}</code><button style={button} disabled={busy} onClick={()=>void run()}>{busy?"Đang kiểm tra...":"Gửi GET"}</button></div>{error&&<small style={{color:"#fca5a5"}}>{error}</small>}{result&&<><small style={{color:result.status<400?"#86efac":"#fca5a5"}}>HTTP {result.status} · {result.ms} ms</small><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:260,overflow:"auto",padding:10,borderRadius:8,background:"var(--bg2)",fontSize:11}}>{result.body}</pre></>}</article>;}

export default function ManagerExpansion(){
 const [section,setSection]=useState<Section>("customers");
 const [data,setData]=useState<Record<Section,Row[]>>({customers:[],billing:[],incidents:[],experiments:[],pages:[],playground:[],quality:[],plans:[],dependencies:[]});
 const [products,setProducts]=useState<Row[]>([]),[incidentEvents,setIncidentEvents]=useState<Row[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[query,setQuery]=useState("");
 const [customer,setCustomer]=useState({display_name:"",email:"",external_ref:"",notes:"",tags:"",email_updates:false,product_updates:false});
 const [bill,setBill]=useState({reference:"",amount:"",currency:"VND",description:"",customer_id:""});
 const [incident,setIncident]=useState({title:"",description:"",severity:"medium"});
 const [experiment,setExperiment]=useState({name:"",hypothesis:""});
 const [page,setPage]=useState({slug:"",title:"",body:""});
 const [plan,setPlan]=useState({product_id:"",plan_name:"",amount:"0",currency:"VND",billing_interval:"one_time",description:""});
 const [dependency,setDependency]=useState({product_id:"",depends_on_product_id:"",dependency_type:"required",notes:""});
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{const r=await fetch("/api/expansion",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Không tải được dữ liệu.");
   setData({customers:d.customers||[],billing:d.billing||[],incidents:d.incidents||[],experiments:d.experiments||[],pages:d.pages||[],playground:[],quality:[],plans:d.plans||[],dependencies:d.dependencies||[]});
   setProducts(d.products||[]);setIncidentEvents(d.incident_events||[]);
  }catch(e){setError(e instanceof Error?e.message:"Không tải được Expansion Center.");}finally{setBusy(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 async function send(action:string,body:Record<string,unknown>){
  setBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/expansion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...body})}),d=await r.json();if(!r.ok)throw new Error(d.error||"Lưu thất bại.");setNotice("Đã lưu thành công.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Lưu thất bại.");}finally{setBusy(false);}
 }
 async function patch(resource:Section,id:string,body:Record<string,unknown>){
  setBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/expansion",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({resource,id,...body})}),d=await r.json();if(!r.ok)throw new Error(d.error||"Cập nhật thất bại.");setNotice("Đã cập nhật.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Cập nhật thất bại.");}finally{setBusy(false);}
 }
 async function remove(resource:Section,id:string){
  if(!confirm("Xóa bản ghi này?"))return;
  setBusy(true);try{const r=await fetch("/api/expansion?resource="+resource+"&id="+encodeURIComponent(id),{method:"DELETE"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Xóa thất bại.");setNotice("Đã xóa.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Xóa thất bại.");}finally{setBusy(false);}
 }
 const visible=useMemo(()=>data[section].filter(x=>JSON.stringify(x).toLowerCase().includes(query.toLowerCase())),[data,section,query]);
 const stats=[["Khách hàng",data.customers.length],["Bản ghi thanh toán",data.billing.length],["Sự cố chưa đóng",data.incidents.filter(x=>x.status!=="resolved").length]];
 const fieldInput=(value:string,onChange:(v:string)=>void,placeholder:string,type="text")=><input style={field} type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>;
 return <section style={{display:"grid",gap:14}}>
  <div style={{...panel,background:"radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.17),transparent 45%),var(--panel)"}}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><small style={{letterSpacing:2,color:"var(--blue)",fontWeight:800}}>MR0C / EXPANSION CENTER</small><h2 style={{margin:"5px 0",fontSize:23}}>Business & Operations Studio</h2><p style={{margin:0,color:"var(--muted)",fontSize:13}}>CRM · Billing Ledger · Pricing · Dependencies · Incident Timeline · Experiments · CMS · API Playground · Data Quality</p></div><button style={button} disabled={busy} onClick={()=>void load()}><RefreshCw size={14} style={{verticalAlign:"middle"}}/> Làm mới</button></div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:8}}>{stats.map(([label,value])=><div key={label} style={{...panel,padding:10,gap:4}}><small style={{color:"var(--muted)"}}>{label}</small><b style={{fontSize:22}}>{value}</b></div>)}</div>
  </div>
  {error&&<div role="alert" style={{...panel,borderColor:"#b45353",color:"#fca5a5"}}>{error}</div>}
  {notice&&<div role="status" style={{...panel,borderColor:"#27835c",color:"#86efac"}}>{notice}</div>}
  <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{sections.map(x=>{const Icon=x.icon;return <button key={x.id} style={{...button,background:section===x.id?"var(--blue2)":"var(--panel2)",color:section===x.id?"#fff":"var(--text)"}} onClick={()=>setSection(x.id)}><Icon size={14} style={{verticalAlign:"middle"}}/> {x.label}</button>;})}</div>
  <input style={field} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm trong mục đang mở..."/>
  {section==="customers"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("customer",{...customer,tags:customer.tags.split(",").map(x=>x.trim()).filter(Boolean),contact_preferences:{email_updates:customer.email_updates,product_updates:customer.product_updates}});setCustomer({display_name:"",email:"",external_ref:"",notes:"",tags:"",email_updates:false,product_updates:false});}}>
   <b>Thêm hồ sơ khách hàng</b>{fieldInput(customer.display_name,v=>setCustomer(x=>({...x,display_name:v})),"Tên khách hàng")}
   {fieldInput(customer.email,v=>setCustomer(x=>({...x,email:v})),"Email (không bắt buộc)","email")}
   {fieldInput(customer.external_ref,v=>setCustomer(x=>({...x,external_ref:v})),"Mã tham chiếu bên ngoài")}
   {fieldInput(customer.tags,v=>setCustomer(x=>({...x,tags:v})),"Nhãn khách hàng, cách nhau bằng dấu phẩy")}
   <div style={{display:"flex",gap:14,flexWrap:"wrap",fontSize:13}}><label><input type="checkbox" checked={customer.email_updates} onChange={e=>setCustomer(x=>({...x,email_updates:e.target.checked}))}/> Cho phép email</label><label><input type="checkbox" checked={customer.product_updates} onChange={e=>setCustomer(x=>({...x,product_updates:e.target.checked}))}/> Nhận cập nhật sản phẩm</label></div>
   <textarea style={field} rows={2} value={customer.notes} onChange={e=>setCustomer(x=>({...x,notes:e.target.value}))} placeholder="Ghi chú nội bộ"/>
   <button style={primary} disabled={busy||!customer.display_name.trim()}><Plus size={14} style={{verticalAlign:"middle"}}/> Tạo khách hàng</button>
  </form>}
  {section==="billing"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("billing",bill);setBill({reference:"",amount:"",currency:"VND",description:"",customer_id:""});}}>
   <b>Tạo bản ghi thanh toán</b><small style={{color:"var(--muted)"}}>Đây là sổ ghi nhận nội bộ, không tự thu tiền hoặc kết nối cổng thanh toán.</small>
   {fieldInput(bill.reference,v=>setBill(x=>({...x,reference:v})),"Mã hóa đơn / tham chiếu")}
   <div style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:8}}>{fieldInput(bill.amount,v=>setBill(x=>({...x,amount:v})),"Số tiền","number")}{fieldInput(bill.currency,v=>setBill(x=>({...x,currency:v.toUpperCase()})),"VND")}</div>
   <select style={field} value={bill.customer_id} onChange={e=>setBill(x=>({...x,customer_id:e.target.value}))}><option value="">Không gắn khách hàng</option>{data.customers.map(c=><option key={c.id} value={c.id}>{c.display_name}</option>)}</select>
   {fieldInput(bill.description,v=>setBill(x=>({...x,description:v})),"Nội dung")}
   <button style={primary} disabled={busy||!bill.reference.trim()||!bill.amount.trim()}><Plus size={14} style={{verticalAlign:"middle"}}/> Tạo bản ghi</button>
  </form>}
  {section==="incidents"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("incident",incident);setIncident({title:"",description:"",severity:"medium"});}}>
   <b>Ghi nhận sự cố</b>{fieldInput(incident.title,v=>setIncident(x=>({...x,title:v})),"Tiêu đề sự cố")}
   <select style={field} value={incident.severity} onChange={e=>setIncident(x=>({...x,severity:e.target.value}))}><option value="low">Thấp</option><option value="medium">Trung bình</option><option value="high">Cao</option><option value="critical">Nghiêm trọng</option></select>
   <textarea style={field} rows={3} value={incident.description} onChange={e=>setIncident(x=>({...x,description:e.target.value}))} placeholder="Mô tả và ảnh hưởng"/>
   <button style={primary} disabled={busy||!incident.title.trim()}><Plus size={14} style={{verticalAlign:"middle"}}/> Tạo sự cố</button>
  </form>}
  {section==="plans"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("plan",plan);setPlan({product_id:"",plan_name:"",amount:"0",currency:"VND",billing_interval:"one_time",description:""});}}>
   <b>Tạo gói giá sản phẩm</b>
   <select style={field} value={plan.product_id} onChange={e=>setPlan(x=>({...x,product_id:e.target.value}))}><option value="">Chọn sản phẩm</option>{products.map(p=><option key={p.product_id} value={p.product_id}>{p.name} · {p.product_id}</option>)}</select>
   {fieldInput(plan.plan_name,v=>setPlan(x=>({...x,plan_name:v})),"Tên gói")}
   <div style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:8}}>{fieldInput(plan.amount,v=>setPlan(x=>({...x,amount:v})),"Giá","number")}{fieldInput(plan.currency,v=>setPlan(x=>({...x,currency:v.toUpperCase()})),"VND")}</div>
   <select style={field} value={plan.billing_interval} onChange={e=>setPlan(x=>({...x,billing_interval:e.target.value}))}><option value="one_time">Một lần</option><option value="monthly">Hàng tháng</option><option value="yearly">Hàng năm</option></select>
   {fieldInput(plan.description,v=>setPlan(x=>({...x,description:v})),"Mô tả gói")}
   <button style={primary} disabled={busy||!plan.product_id||!plan.plan_name.trim()}><Plus size={14} style={{verticalAlign:"middle"}}/> Tạo gói giá</button>
  </form>}
  {section==="dependencies"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("dependency",dependency);setDependency({product_id:"",depends_on_product_id:"",dependency_type:"required",notes:""});}}>
   <b>Khai báo phụ thuộc sản phẩm</b>
   <select style={field} value={dependency.product_id} onChange={e=>setDependency(x=>({...x,product_id:e.target.value}))}><option value="">Sản phẩm chính</option>{products.map(p=><option key={p.product_id} value={p.product_id}>{p.name} · {p.product_id}</option>)}</select>
   <select style={field} value={dependency.depends_on_product_id} onChange={e=>setDependency(x=>({...x,depends_on_product_id:e.target.value}))}><option value="">Phụ thuộc vào</option>{products.filter(p=>p.product_id!==dependency.product_id).map(p=><option key={p.product_id} value={p.product_id}>{p.name} · {p.product_id}</option>)}</select>
   <select style={field} value={dependency.dependency_type} onChange={e=>setDependency(x=>({...x,dependency_type:e.target.value}))}><option value="required">Bắt buộc</option><option value="optional">Tùy chọn</option></select>
   {fieldInput(dependency.notes,v=>setDependency(x=>({...x,notes:v})),"Ghi chú")}
   <button style={primary} disabled={busy||!dependency.product_id||!dependency.depends_on_product_id}><Plus size={14} style={{verticalAlign:"middle"}}/> Thêm phụ thuộc</button>
  </form>}
  {section==="experiments"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("experiment",experiment);setExperiment({name:"",hypothesis:""});}}>
   <b>Tạo thử nghiệm A/B</b>{fieldInput(experiment.name,v=>setExperiment(x=>({...x,name:v})),"Tên thử nghiệm")}
   <textarea style={field} rows={2} value={experiment.hypothesis} onChange={e=>setExperiment(x=>({...x,hypothesis:e.target.value}))} placeholder="Giả thuyết cần kiểm chứng"/>
   <button style={primary} disabled={busy||!experiment.name.trim()}><Plus size={14} style={{verticalAlign:"middle"}}/> Tạo thử nghiệm</button>
  </form>}
  {section==="pages"&&<form style={panel} onSubmit={e=>{e.preventDefault();void send("page",page);setPage({slug:"",title:"",body:""});}}>
   <b>Tạo trang nội dung</b>{fieldInput(page.slug,v=>setPage(x=>({...x,slug:v.toLowerCase().replace(/[^a-z0-9-]/g,"-")})),"slug-trang")}
   {fieldInput(page.title,v=>setPage(x=>({...x,title:v})),"Tiêu đề")}
   <textarea style={field} rows={6} value={page.body} onChange={e=>setPage(x=>({...x,body:e.target.value}))} placeholder="Nội dung dạng văn bản / Markdown"/>
   <button style={primary} disabled={busy||!page.slug.trim()||!page.title.trim()}><Plus size={14} style={{verticalAlign:"middle"}}/> Tạo trang nháp</button>
  </form>}

  {section==="playground"&&<div style={panel}>
   <b>API Playground · Chỉ GET / chỉ endpoint nội bộ cho phép</b>
   <p style={{margin:0,color:"var(--muted)",fontSize:13}}>Không nhập URL tùy ý, không gửi dữ liệu thay đổi và không hiển thị nội dung License hoặc secret.</p>
   {["/api/status","/api/products","/api/system-health","/api/plugins"].map(path=><ApiProbe key={path} path={path}/>)}
  </div>}
  {section==="quality"&&<div style={panel}>
   <b>Data Quality · Kiểm tra dữ liệu cần xem lại</b>
   <p style={{margin:0,color:"var(--muted)",fontSize:13}}>Các cảnh báo mang tính gợi ý, không tự sửa hoặc xóa dữ liệu.</p>
   {[
    ["Khách hàng chưa có email",data.customers.filter(x=>!x.email).length,"Email là tùy chọn; chỉ rà soát nếu cần liên hệ."],
    ["Bản ghi thanh toán chưa gắn khách hàng",data.billing.filter(x=>!x.customer_id).length,"Kiểm tra xem bản ghi có cần liên kết hồ sơ khách hàng."],
    ["Sự cố chưa đóng",data.incidents.filter(x=>x.status!=="resolved").length,"Theo dõi các sự cố còn đang mở."],
    ["Trang đã xuất bản nhưng nội dung trống",data.pages.filter(x=>x.status==="published"&&!String(x.body||"").trim()).length,"Bổ sung nội dung trước khi chia sẻ trang."],
    ["Thử nghiệm đang chạy",data.experiments.filter(x=>x.status==="running").length,"Xác nhận thử nghiệm còn cần tiếp tục."]
   ].map(([label,count,hint])=><div key={String(label)} style={{borderTop:"1px solid var(--line)",paddingTop:10,display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><div><b>{label}</b><small style={{display:"block",color:"var(--muted)"}}>{hint}</small></div><strong>{count}</strong></div>)}
  </div>}
  <div style={panel}>
   <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><b>{sections.find(x=>x.id===section)?.label} · {visible.length}</b><small style={{color:"var(--muted)"}}>Cập nhật {fmt(new Date().toISOString())}</small></div>
   {!visible.length&&<p style={{color:"var(--muted)",margin:0}}>Chưa có dữ liệu phù hợp.</p>}
   {visible.map(row=><article key={row.id} style={{borderTop:"1px solid var(--line)",paddingTop:11,display:"grid",gap:7}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"start",flexWrap:"wrap"}}><div style={{minWidth:0,flex:1}}>
     <b>{row.display_name||row.reference||row.title||row.plan_name||row.product_id||row.name||row.slug}</b>
     <div style={{fontSize:12,color:"var(--muted)",marginTop:3}}>{row.email||row.description||row.hypothesis||row.external_ref||row.status||row.severity||row.depends_on_product_id||""}</div>
     {row.amount!==undefined&&<div style={{fontWeight:800,marginTop:4}}>{Number(row.amount).toLocaleString("vi-VN")} {row.currency} · {row.status}</div>}
     {row.notes&&<p style={{margin:"5px 0",whiteSpace:"pre-wrap"}}>{row.notes}</p>}
     {section==="customers"&&row.tags?.length>0&&<small style={{color:"var(--blue)"}}>Nhãn: {row.tags.join(", ")}</small>}
     {section==="customers"&&data.billing.filter(x=>x.customer_id===row.id).length>0&&<small style={{color:"var(--muted)"}}>Lịch sử thanh toán: {data.billing.filter(x=>x.customer_id===row.id).length} bản ghi</small>}
     {section==="incidents"&&incidentEvents.filter(x=>x.incident_id===row.id).length>0&&<div style={{borderTop:"1px solid var(--line)",paddingTop:6,display:"grid",gap:4}}><small style={{fontWeight:700}}>Incident timeline</small>{incidentEvents.filter(x=>x.incident_id===row.id).slice(0,8).map(ev=><small key={ev.id} style={{color:"var(--muted)"}}>{fmt(ev.created_at)} · {ev.message}</small>)}</div>}
     {row.body&&<p style={{margin:"5px 0",whiteSpace:"pre-wrap",maxHeight:120,overflow:"hidden"}}>{row.body}</p>}
     <small style={{color:"var(--muted)"}}>{fmt(row.created_at)}</small>
    </div><button style={{...button,padding:7}} title="Xóa" disabled={busy} onClick={()=>void remove(section,row.id)}><Trash2 size={14}/></button></div>
    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
     {section==="billing"&&<>{["pending","paid","refunded","void"].map(status=><button key={status} style={button} disabled={busy||row.status===status} onClick={()=>void patch(section,row.id,{status})}>{status}</button>)}</>}
     {section==="incidents"&&<>{["investigating","monitoring","resolved"].map(status=><button key={status} style={button} disabled={busy||row.status===status} onClick={()=>void patch(section,row.id,{status})}>{status}</button>)}</>}
     {section==="experiments"&&<>{["running","paused","completed"].map(status=><button key={status} style={button} disabled={busy||row.status===status} onClick={()=>void patch(section,row.id,{status})}>{status}</button>)}</>}
     {section==="pages"&&<>{["published","archived"].map(status=><button key={status} style={button} disabled={busy||row.status===status} onClick={()=>void patch(section,row.id,{status})}>{status}</button>)}</>}
     {section==="plans"&&<button style={button} disabled={busy} onClick={()=>void patch(section,row.id,{is_active:!row.is_active})}>{row.is_active?"Tắt gói":"Bật gói"}</button>}
     {section==="dependencies"&&<button style={button} disabled={busy} onClick={()=>void patch(section,row.id,{is_active:!row.is_active})}>{row.is_active?"Tắt liên kết":"Bật liên kết"}</button>}
     {section==="customers"&&<button style={button} disabled={busy} onClick={()=>void patch(section,row.id,{status:row.status==="active"?"inactive":"active"})}>{row.status==="active"?"Ngừng hoạt động":"Kích hoạt lại"}</button>}
    </div>
   </article>)}
  </div>
  <small style={{color:"var(--muted)"}}>Chỉ Server Owner được truy cập. Các bản ghi tài chính chỉ là dữ liệu quản trị nội bộ; không xử lý thanh toán thực tế. Các bản ghi thử nghiệm và trang nội dung hiện được quản lý nội bộ; chưa tự động xuất bản ra website công khai.</small>
 </section>;
}
