"use client";
import {useCallback,useEffect,useState} from "react";
import {RefreshCw,Plus,Trash2,Code2,Plug,BookOpen,Database,Workflow} from "lucide-react";
type Row=Record<string,any>;
type Kind="schemas"|"integrations"|"faqs"|"exports"|"consumers"|"media";
const tabs:{id:Kind;label:string;icon:any}[]=[
 {id:"schemas",label:"API Schemas",icon:Code2},{id:"integrations",label:"Integrations",icon:Plug},
 {id:"faqs",label:"FAQ Builder",icon:BookOpen},{id:"exports",label:"Export Profiles",icon:Database},{id:"consumers",label:"API Consumers",icon:Workflow},{id:"media",label:"Media Library",icon:BookOpen}
];
const panel:React.CSSProperties={border:"1px solid var(--line)",background:"var(--panel)",borderRadius:13,padding:14,display:"grid",gap:9};
const field:React.CSSProperties={width:"100%",padding:"10px 12px",borderRadius:9,border:"1px solid var(--line2)",background:"var(--bg2)",color:"var(--text)",minWidth:0};
const btn:React.CSSProperties={padding:"8px 11px",borderRadius:9,border:"1px solid var(--line2)",background:"var(--panel2)",color:"var(--text)",fontWeight:700,cursor:"pointer"};
const primary:React.CSSProperties={...btn,background:"var(--blue2)",color:"#fff",borderColor:"transparent"};
export default function ManagerPlatformStudio(){
 const [kind,setKind]=useState<Kind>("schemas"),[data,setData]=useState<Record<Kind,Row[]>>({schemas:[],integrations:[],faqs:[],exports:[],consumers:[],media:[]});
 const [products,setProducts]=useState<Row[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [form,setForm]=useState<Record<string,string>>({name:"",version:"1.0.0",description:"",spec:'{"openapi":"3.1.0","info":{"title":"Example API","version":"1.0.0"},"paths":{}}',provider:"",display_name:"",category:"developer",scopes:"",notes:"",question:"",answer:"",locale:"vi-VN",source_table:"products",format:"json",contact:"",product_id:"",asset_url:"",alt_text:"",mime_type:"image/png",media_category:"general"});
 const load=useCallback(async()=>{setBusy(true);setError("");try{const r=await fetch("/api/platform-studio",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Không tải được dữ liệu.");setData({schemas:d.schemas||[],integrations:d.integrations||[],faqs:d.faqs||[],exports:d.exports||[],consumers:d.consumers||[],media:d.media||[]});setProducts(d.products||[]);}catch(e){setError(e instanceof Error?e.message:"Lỗi tải dữ liệu.");}finally{setBusy(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const set=(key:string,value:string)=>setForm(x=>({...x,[key]:value}));
 async function save(action:string,payload:Record<string,unknown>){setBusy(true);setError("");setNotice("");try{const r=await fetch("/api/platform-studio",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...payload})}),d=await r.json();if(!r.ok)throw new Error(d.error||"Lưu thất bại.");setNotice("Đã thêm bản ghi.");await load();}catch(e){setError(e instanceof Error?e.message:"Lưu thất bại.");}finally{setBusy(false);}}
 async function status(id:string,value:string){setBusy(true);try{const r=await fetch("/api/platform-studio",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({resource:(kind==="media"?"media":kind.slice(0,-1)),id,status:value})}),d=await r.json();if(!r.ok)throw new Error(d.error||"Cập nhật thất bại.");setNotice("Đã cập nhật trạng thái.");await load();}catch(e){setError(e instanceof Error?e.message:"Cập nhật thất bại.");}finally{setBusy(false);}}
 async function remove(id:string){if(!confirm("Xóa bản ghi này?"))return;setBusy(true);try{const r=await fetch("/api/platform-studio?resource="+(kind==="media"?"media":kind.slice(0,-1))+"&id="+encodeURIComponent(id),{method:"DELETE"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Xóa thất bại.");await load();}catch(e){setError(e instanceof Error?e.message:"Xóa thất bại.");}finally{setBusy(false);}}
 async function runExport(id:string){setBusy(true);setError("");try{const r=await fetch("/api/platform-studio",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"run-export",id})}),d=await r.json();if(!r.ok)throw new Error(d.error||"Xuất dữ liệu thất bại.");const quote=(v:unknown)=>"\""+String(v??"").replace(/"/g,'""')+"\"";let content:string,mime:string;if(d.format==="csv"){content=[d.columns.map(quote).join(","),...d.rows.map((row:Row)=>d.columns.map((col:string)=>quote(typeof row[col]==="object"?JSON.stringify(row[col]):row[col])).join(","))].join("\r\n");mime="text/csv;charset=utf-8";}else{content=JSON.stringify(d.rows,null,2);mime="application/json;charset=utf-8";}const blob=new Blob([content],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(d.filename||"mroc-export")+"."+(d.format==="csv"?"csv":"json");document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);setNotice("Đã tạo file xuất dữ liệu.");}catch(e){setError(e instanceof Error?e.message:"Xuất dữ liệu thất bại.");}finally{setBusy(false);}}
 const input=(key:string,placeholder:string,type="text")=><input style={field} value={form[key]||""} type={type} onChange={e=>set(key,e.target.value)} placeholder={placeholder}/>;
 const list=data[kind];
 return <section style={{display:"grid",gap:13}}>
  <div style={{...panel,background:"radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.16),transparent 45%),var(--panel)"}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",flexWrap:"wrap"}}><div><small style={{color:"var(--blue)",fontWeight:800,letterSpacing:2}}>MR0C / PLATFORM STUDIO</small><h2 style={{margin:"5px 0"}}>Developer, Content & Data Studio</h2><p style={{margin:0,color:"var(--muted)",fontSize:13}}>API schema registry · Integration catalog · FAQ · Export profiles · API consumers · Media Library</p></div><button style={btn} disabled={busy} onClick={()=>void load()}><RefreshCw size={14}/> Làm mới</button></div>
  </div>
  {error&&<div role="alert" style={{...panel,borderColor:"#b45353",color:"#fca5a5"}}>{error}</div>}{notice&&<div role="status" style={{...panel,borderColor:"#27835c",color:"#86efac"}}>{notice}</div>}
  <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{tabs.map(t=>{const Icon=t.icon;return <button key={t.id} style={{...btn,background:kind===t.id?"var(--blue2)":"var(--panel2)",color:kind===t.id?"#fff":"var(--text)"}} onClick={()=>setKind(t.id)}><Icon size={14} style={{verticalAlign:"middle"}}/> {t.label} · {data[t.id].length}</button>;})}</div>
  {kind==="schemas"&&<form style={panel} onSubmit={e=>{e.preventDefault();void save("schema",{name:form.name,version:form.version,description:form.description,spec:form.spec});}}>
   <b>Đăng ký API schema</b>{input("name","Tên API / schema")}{input("version","Phiên bản")}{input("description","Mô tả")}
   <textarea style={field} rows={8} value={form.spec} onChange={e=>set("spec",e.target.value)} placeholder="OpenAPI JSON"/>
   <button style={primary} disabled={busy||!form.name.trim()||!form.version.trim()}><Plus size={14}/> Lưu schema nháp</button>
  </form>}
  {kind==="integrations"&&<form style={panel} onSubmit={e=>{e.preventDefault();void save("integration",{provider:form.provider,display_name:form.display_name,category:form.category,scopes:form.scopes.split(",").map(x=>x.trim()).filter(Boolean),notes:form.notes});}}>
   <b>Thêm dịch vụ vào danh mục tích hợp</b><small style={{color:"var(--muted)"}}>Chỉ lưu danh mục, phạm vi quyền và ghi chú; không lưu OAuth token, API secret hoặc thông tin đăng nhập.</small>
   {input("provider","Provider ID (ví dụ: resend)")}{input("display_name","Tên hiển thị")}
   <select style={field} value={form.category} onChange={e=>set("category",e.target.value)}><option value="developer">Developer</option><option value="storage">Storage</option><option value="email">Email</option><option value="payments">Payments</option><option value="analytics">Analytics</option><option value="other">Khác</option></select>
   {input("scopes","Phạm vi quyền, cách nhau dấu phẩy")}{input("notes","Ghi chú")}
   <button style={primary} disabled={busy||!form.provider.trim()||!form.display_name.trim()}><Plus size={14}/> Thêm tích hợp</button>
  </form>}
  {kind==="faqs"&&<form style={panel} onSubmit={e=>{e.preventDefault();void save("faq",{question:form.question,answer:form.answer,category:form.category,locale:form.locale});}}>
   <b>Tạo câu hỏi thường gặp</b>{input("question","Câu hỏi")}{input("category","Danh mục")}
   <select style={field} value={form.locale} onChange={e=>set("locale",e.target.value)}><option value="vi-VN">Tiếng Việt</option><option value="en-US">English</option></select>
   <textarea style={field} rows={5} value={form.answer} onChange={e=>set("answer",e.target.value)} placeholder="Câu trả lời"/>
   <button style={primary} disabled={busy||!form.question.trim()||!form.answer.trim()}><Plus size={14}/> Tạo FAQ nháp</button>
  </form>}
  {kind==="exports"&&<form style={panel} onSubmit={e=>{e.preventDefault();void save("export",{name:form.name,source_table:form.source_table,format:form.format});}}>
   <b>Tạo cấu hình xuất dữ liệu</b>{input("name","Tên cấu hình")}
   <select style={field} value={form.source_table} onChange={e=>set("source_table",e.target.value)}>{["products","manager_customers","manager_billing_records","manager_incidents","manager_experiments","manager_content_pages","manager_pricing_plans","manager_product_dependencies","manager_api_schemas","manager_integrations","manager_faq_entries","manager_api_consumers","manager_media_assets"].map(t=><option key={t} value={t}>{t}</option>)}</select>
   <select style={field} value={form.format} onChange={e=>set("format",e.target.value)}><option value="json">JSON</option><option value="csv">CSV</option></select>
   <button style={primary} disabled={busy||!form.name.trim()}><Plus size={14}/> Lưu cấu hình</button>
  </form>}
  {kind==="media"&&<form style={panel} onSubmit={e=>{e.preventDefault();void save("media",{title:form.name,asset_url:form.asset_url,alt_text:form.alt_text,mime_type:form.mime_type,category:form.media_category});}}>
   <b>Thêm tài nguyên media</b><small style={{color:"var(--muted)"}}>Lưu metadata và URL HTTPS; tệp vẫn được lưu tại nhà cung cấp lưu trữ hiện tại.</small>
   {input("name","Tên tài nguyên")}{input("asset_url","URL HTTPS của tệp")}{input("alt_text","Văn bản thay thế (alt text)")}
   <select style={field} value={form.mime_type} onChange={e=>set("mime_type",e.target.value)}><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option><option value="image/svg+xml">SVG</option><option value="video/mp4">MP4</option><option value="application/pdf">PDF</option></select>
   {input("media_category","Danh mục")}<button style={primary} disabled={busy||!form.name.trim()||!form.asset_url.startsWith("https://")}><Plus size={14}/> Thêm tài nguyên</button>
  </form>}
  {kind==="consumers"&&<form style={panel} onSubmit={e=>{e.preventDefault();void save("consumer",{name:form.name,contact:form.contact,description:form.description,product_id:form.product_id,notes:form.notes});}}>
   <b>Đăng ký ứng dụng sử dụng API</b>{input("name","Tên ứng dụng")}{input("contact","Đầu mối liên hệ")}{input("description","Mô tả")}
   <select style={field} value={form.product_id} onChange={e=>set("product_id",e.target.value)}><option value="">Không gắn sản phẩm</option>{products.map(p=><option key={p.product_id} value={p.product_id}>{p.name}</option>)}</select>
   {input("notes","Ghi chú")}<button style={primary} disabled={busy||!form.name.trim()}><Plus size={14}/> Thêm API consumer</button>
  </form>}
  <div style={panel}><b>{tabs.find(t=>t.id===kind)?.label} · {list.length}</b>
   {!list.length&&<p style={{color:"var(--muted)",margin:0}}>Chưa có dữ liệu.</p>}
   {list.map(row=><article key={row.id} style={{borderTop:"1px solid var(--line)",paddingTop:10,display:"grid",gap:7}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"start"}}><div style={{minWidth:0}}><b>{row.name||row.display_name||row.question||row.provider||row.title}</b><small style={{display:"block",color:"var(--muted)",overflowWrap:"anywhere"}}>{row.version||row.category||row.source_table||row.contact||row.description||row.provider||row.asset_url||""}</small>{row.notes&&<small style={{display:"block",color:"var(--muted)"}}>{row.notes}</small>}</div><button style={btn} title="Xóa" disabled={busy} onClick={()=>void remove(row.id)}><Trash2 size={14}/></button></div>
    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
     {kind==="exports"&&<button style={primary} disabled={busy} onClick={()=>void runExport(row.id)}>Xuất file</button>}
     {(["draft","active","archived","planned","listed","disabled","published","inactive"] as string[]).filter(s=>s!==row.status&&((kind==="schemas"&&["draft","active","archived"].includes(s))||(kind==="integrations"&&["planned","listed","disabled"].includes(s))||(kind==="faqs"&&["draft","published","archived"].includes(s))||(kind==="consumers"&&["active","inactive","archived"].includes(s))||(kind==="media"&&["active","archived"].includes(s)))).map(s=><button key={s} style={btn} disabled={busy} onClick={()=>void status(row.id,s)}>{s}</button>)}
    </div>
   </article>)}
  </div>
  <small style={{color:"var(--muted)"}}>Chỉ Server Owner. Integration Catalog không thực hiện OAuth hoặc lưu secrets. Export Profiles chỉ xuất các cột nằm trong danh sách cho phép, tối đa 5.000 dòng; không bao gồm License Key hoặc secrets.</small>
 </section>;
}
