"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AppWindow, Archive, Bell, Blocks, BookOpen, BriefcaseBusiness,
  ChartNoAxesCombined, Check, ChevronRight, Cloud, Code2, Command, Database, FileArchive, Layers3,
  FileText, Globe2, LayoutDashboard, LifeBuoy, LockKeyhole, Palette, Puzzle,
  RefreshCw, Rocket, Search, Settings2, ShieldCheck, SlidersHorizontal,
  Sparkles, Workflow, X
} from "lucide-react";

type ModuleId = "ui-studio"|"theme-marketplace"|"widget-studio"|"activity-center"|"file-vault"|"workflow"|"command-center"|"notification-center"|"analytics"|"support-desk"|"backup-center"|"api-center"|"quick-search"|"integration-hub"|"system-monitor"|"release-center"|"identity-studio"|"automation-center"|"language-center"|"security-center"|"approval-workflow"|"product-health"|"plugin-marketplace"|"database-explorer"|"multi-workspace"|"system-health-score";
type ModuleItem = {id:ModuleId;name:string;group:string;description:string;icon:React.ComponentType<{size?:number}>;ownerOnly?:boolean;permission?:string;action?:string};
type Preferences = {theme:string;layout:"comfortable"|"compact";locale:"vi"|"en";widgets:string[];pinnedModules:ModuleId[]};
const defaults:Preferences={theme:"midnight",layout:"comfortable",locale:"vi",widgets:["quick-stats","recent-activity","notifications","support","products","shortcuts"],pinnedModules:[]};
const modules:ModuleItem[]=[
{id:"ui-studio",name:"UI Studio",group:"Creative",description:"Tùy chỉnh bố cục, mật độ và trải nghiệm giao diện.",icon:Palette,action:"studio"},
{id:"theme-marketplace",name:"Theme Marketplace",group:"Creative",description:"Chọn bộ màu và phong cách giao diện.",icon:Sparkles,action:"themes"},
{id:"widget-studio",name:"Widget Studio",group:"Creative",description:"Bật/tắt và sắp xếp các tiện ích dashboard.",icon:Blocks,action:"widgets"},
{id:"activity-center",name:"Activity Center",group:"Creative",description:"Nhật ký hoạt động và lịch sử thao tác.",icon:Activity,ownerOnly:true,action:"activity"},
{id:"file-vault",name:"File Vault",group:"Creative",description:"Kho tài liệu và tài nguyên Workspace.",icon:FileArchive,ownerOnly:true,action:"workspace"},
{id:"workflow",name:"Workflow",group:"Creative",description:"Bảng công việc, checklist và quy trình.",icon:Workflow,ownerOnly:true,action:"workspace"},
{id:"command-center",name:"Command Center",group:"Creative",description:"Trung tâm điều khiển và bảng tổng quan.",icon:Command,ownerOnly:true,action:"dashboard"},
{id:"notification-center",name:"Notification Center",group:"Operations",description:"Thông báo hệ thống và bản tin.",icon:Bell,permission:"news.manage",action:"notifications"},
{id:"analytics",name:"Analytics",group:"Operations",description:"Thống kê License, thiết bị, sản phẩm và Ticket.",icon:ChartNoAxesCombined,ownerOnly:true,action:"analytics"},
{id:"support-desk",name:"Support Desk",group:"Operations",description:"Tiếp nhận và xử lý yêu cầu hỗ trợ.",icon:LifeBuoy,permission:"support.manage",action:"support"},
{id:"backup-center",name:"Backup Center",group:"Operations",description:"Sao lưu và khôi phục dữ liệu quản trị.",icon:Archive,ownerOnly:true,action:"backup"},
{id:"api-center",name:"API Center",group:"Developer",description:"API keys, webhook và lịch sử tích hợp.",icon:Code2,ownerOnly:true,action:"api"},
{id:"quick-search",name:"Quick Search",group:"Developer",description:"Tìm nhanh trang và chức năng bằng Ctrl + K.",icon:Search,action:"search"},
{id:"integration-hub",name:"Integration Hub",group:"Developer",description:"Hướng dẫn tích hợp và kết nối sản phẩm.",icon:Puzzle,permission:"keys.view",action:"guide"},
{id:"system-monitor",name:"System Monitor",group:"Developer",description:"Trạng thái dịch vụ và sản phẩm.",icon:ShieldCheck,ownerOnly:true,action:"system"},
{id:"release-center",name:"Release Center",group:"Developer",description:"Phiên bản sản phẩm và thông tin phát hành.",icon:Rocket,ownerOnly:true,action:"releases"},
{id:"identity-studio",name:"Identity Studio",group:"Personal",description:"Hồ sơ, thông tin hiển thị và nhận diện tài khoản.",icon:BriefcaseBusiness,permission:"chat.use",action:"identity"},
{id:"automation-center",name:"Automation Center",group:"Personal",description:"Lịch tác vụ và quy tắc tự động.",icon:Settings2,ownerOnly:true,action:"tasks"},
{id:"language-center",name:"Language Center",group:"Personal",description:"Ngôn ngữ và tùy chọn hiển thị.",icon:Globe2,action:"language"},
{id:"security-center",name:"Security Center",group:"Operations",description:"Nhật ký bảo mật và cảnh báo hoạt động.",icon:ShieldCheck,permission:"security.view",action:"governance"},
{id:"approval-workflow",name:"Approval Workflow",group:"Operations",description:"Owner gửi yêu cầu; Server Owner duyệt hoặc từ chối kèm lý do.",icon:Workflow,permission:"approvals.request",action:"governance"},
{id:"product-health",name:"Product Health Monitor",group:"Developer",description:"Theo dõi API, phiên bản, kết nối và lỗi gần đây từng sản phẩm.",icon:Activity,permission:"products.view",action:"governance"},
{id:"plugin-marketplace",name:"Plugin Marketplace",group:"Developer",description:"Cài đặt các gói tính năng tích hợp sẵn đã được kiểm tra.",icon:Puzzle,ownerOnly:true,action:"plugins"},
{id:"database-explorer",name:"Database Explorer",group:"Developer",description:"Xem cấu trúc và số lượng bản ghi database ở chế độ chỉ đọc.",icon:Database,ownerOnly:true,action:"database"},
{id:"multi-workspace",name:"Multi-Workspace",group:"Workspace",description:"Tạo, chuyển đổi và lưu trữ các không gian làm việc độc lập.",icon:Layers3,ownerOnly:true,action:"workspace"},
{id:"system-health-score",name:"System Health Score",group:"Operations",description:"Điểm sức khỏe tổng hợp của API, webhook, automation và backup.",icon:Activity,permission:"security.view",action:"governance"}
];
const themes=[{id:"midnight",name:"Midnight",colors:["#070a10","#101621","#6d8cff"]},{id:"ocean",name:"Ocean",colors:["#06121b","#0c2433","#39b7d8"]},{id:"violet",name:"Violet",colors:["#100b1b","#211638","#a78bfa"]},{id:"emerald",name:"Emerald",colors:["#07150f","#10271c","#48d6a0"]},{id:"amber",name:"Amber",colors:["#171006","#2a1c0d","#f0a35e"]}];
const widgetList=[["quick-stats","Thống kê nhanh"],["recent-activity","Hoạt động gần đây"],["notifications","Thông báo mới"],["support","Ticket hỗ trợ"],["products","Sản phẩm"],["shortcuts","Lối tắt nhanh"]] as const;
const panel:React.CSSProperties={background:"var(--panel)",border:"1px solid var(--line)",borderRadius:16,padding:18};
const button:React.CSSProperties={border:"1px solid var(--line2)",background:"var(--panel2)",color:"var(--text)",borderRadius:10,padding:"9px 12px",fontWeight:700,cursor:"pointer"};
const field:React.CSSProperties={background:"var(--bg2)",border:"1px solid var(--line2)",color:"var(--text)",borderRadius:9,padding:"10px 12px"};
export default function EcosystemCenter({role,permissions,onOpen}:{role:string;permissions:string[];onOpen:(action:string)=>void}){
 const roleDefaults=useMemo<Preferences>(()=>({...defaults,theme:role==="owner"?"midnight":role==="manager_owner"?"ocean":"violet",layout:role==="subadmin"?"compact":"comfortable"}),[role]);
 const [prefs,setPrefs]=useState<Preferences>(roleDefaults),[saved,setSaved]=useState<Preferences>(roleDefaults);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [section,setSection]=useState<"overview"|"studio"|"themes"|"widgets"|"language">("overview"),[query,setQuery]=useState(""),[group,setGroup]=useState("All");
 const isServerOwner=role==="owner";
 const has=(p?:string)=>!p||isServerOwner||(p==="approvals.request"||p==="security.view" ? role==="manager_owner" : permissions.includes(p)||permissions.includes(p.replace(".view",".manage")));
 const load=useCallback(async()=>{setLoading(true);try{const r=await fetch("/api/ecosystem/preferences",{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Không tải được tùy chỉnh.");const next={...roleDefaults,...(j.preferences||{})};setPrefs(next);setSaved(next);}catch(e){setError(e instanceof Error?e.message:"Không tải được dữ liệu.");}finally{setLoading(false);}},[roleDefaults]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  const selected=themes.find(t=>t.id===prefs.theme)||themes[0];
  const root=document.documentElement;
  root.style.setProperty("--bg",selected.colors[0]);
  root.style.setProperty("--panel",selected.colors[1]);
  root.style.setProperty("--blue",selected.colors[2]);
  root.style.setProperty("--blue2",selected.colors[2]);
  root.style.setProperty("--radius",prefs.layout==="compact"?"8px":"14px");
 },[prefs.theme,prefs.layout]);
 async function save(){setBusy(true);setError("");setNotice("");try{const r=await fetch("/api/ecosystem/preferences",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(prefs)});const j=await r.json();if(!r.ok)throw new Error(j.error||"Không lưu được.");const next={...defaults,...j.preferences};setPrefs(next);setSaved(next);setNotice("Đã lưu tùy chỉnh cho tài khoản này.");}catch(e){setError(e instanceof Error?e.message:"Không lưu được tùy chỉnh.");}finally{setBusy(false);}}
 const visible=useMemo(()=>modules.filter(m=>(group==="All"||m.group===group)&&(m.name+" "+m.description).toLowerCase().includes(query.toLowerCase())),[group,query]);
 function openModule(m:ModuleItem){if(m.ownerOnly&&!isServerOwner){setError("Module này chỉ dành cho Server Owner.");return;}if(!has(m.permission)){setError("Tài khoản chưa được cấp quyền sử dụng module này.");return;}if(["studio","themes","widgets","language"].includes(m.action||"")){setSection(m.action as typeof section);return;}if(m.action==="search"){window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,bubbles:true}));return;}onOpen(m.action||"dashboard");}
 const isDirty=JSON.stringify(prefs)!==JSON.stringify(saved);
 if(loading)return <div style={panel}>Đang tải MR0C Creative Ecosystem...</div>;
 return <section style={{display:"grid",gap:14}}>
  <div style={{...panel,background:"radial-gradient(ellipse at 90% 0%,rgba(109,140,255,.18),transparent 45%),var(--panel)",display:"flex",justifyContent:"space-between",alignItems:"center",gap:14,flexWrap:"wrap"}}>
   <div><div style={{fontSize:10,letterSpacing:2,color:"var(--muted)",fontWeight:800}}>MR0C / CREATIVE ECOSYSTEM</div><h2 style={{fontSize:25,margin:"7px 0 4px"}}>Control Center</h2><p style={{margin:0,color:"var(--muted)",fontSize:13}}>22 module · Role: {role==="owner"?"Server Owner":role==="manager_owner"?"Owner":"Modder"} · Tùy chỉnh được lưu theo tài khoản</p></div>
   <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={button} onClick={()=>void load()}><RefreshCw size={14} style={{verticalAlign:"middle"}}/> Làm mới</button><button className="primary" disabled={!isDirty||busy} onClick={()=>void save()}><Check size={15}/> {busy?"Đang lưu...":"Lưu thay đổi"}</button></div>
  </div>
  {error&&<div className="alert error">{error}<button style={{...button,float:"right",padding:"2px 8px"}} onClick={()=>setError("")}>Đóng</button></div>}
  {notice&&<div className="alert success">{notice}</div>}
  <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
   {(["overview","studio","themes","widgets","language"] as const).map(s=><button key={s} style={{...button,background:section===s?"var(--blue2)":"var(--panel2)"}} onClick={()=>setSection(s)}>{({overview:"Tất cả module",studio:"UI Studio",themes:"Theme Marketplace",widgets:"Widget Studio",language:"Language Center"})[s]}</button>)}
  </div>
  {section==="overview"&&<>
   <div style={{...panel,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10}}>
    <div><small style={{color:"var(--muted)"}}>Giao diện hiện tại</small><h3 style={{margin:"5px 0"}}>{themes.find(t=>t.id===prefs.theme)?.name||"Midnight"}</h3></div>
    <div><small style={{color:"var(--muted)"}}>Bố cục</small><h3 style={{margin:"5px 0"}}>{prefs.layout==="compact"?"Compact":"Comfortable"}</h3></div>
    <div><small style={{color:"var(--muted)"}}>Widget đang bật</small><h3 style={{margin:"5px 0"}}>{prefs.widgets.length} / {widgetList.length}</h3></div>
    <div><small style={{color:"var(--muted)"}}>Module</small><h3 style={{margin:"5px 0"}}>19 hệ thống</h3></div>
   </div>
   <div style={{...panel,display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:10,alignItems:"center"}}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm module..." style={field}/><select value={group} onChange={e=>setGroup(e.target.value)} style={field}><option>All</option><option>Creative</option><option>Operations</option><option>Developer</option><option>Personal</option></select></div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(225px,1fr))",gap:12}}>
    {visible.map(m=>{const Icon=m.icon,locked=(m.ownerOnly&&!isServerOwner)||!has(m.permission);return <button key={m.id} onClick={()=>openModule(m)} style={{...panel,textAlign:"left",cursor:"pointer",opacity:locked ? 0.56 : 1,display:"grid",gap:10,transition:"transform .15s,border-color .15s"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{width:38,height:38,borderRadius:11,display:"grid",placeItems:"center",background:"rgba(109,140,255,.13)",color:"var(--blue)"}}><Icon size={19}/></span>{locked?<LockKeyhole size={15} color="var(--muted)"/>:prefs.pinnedModules.includes(m.id)?<Sparkles size={15} color="var(--orange)"/>:<ChevronRight size={16} color="var(--muted)"/>}</div><div><b>{m.name}</b><p style={{fontSize:12,color:"var(--muted)",lineHeight:1.5,margin:"5px 0 0"}}>{m.description}</p></div><small style={{color:"var(--muted)"}}>{m.group} · {locked?"Chưa được cấp quyền":"Mở module"}</small></button>})}
   </div>
  </>}
  {section==="studio"&&<div style={panel}><div style={{display:"flex",alignItems:"center",gap:9}}><SlidersHorizontal/><h3 style={{margin:0}}>UI Studio</h3></div><p style={{color:"var(--muted)",fontSize:13}}>Tùy chỉnh giao diện mặc định của tài khoản. Không thay đổi giao diện của người khác.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:14}}><label style={{display:"grid",gap:7,fontSize:13}}>Mật độ giao diện<select value={prefs.layout} onChange={e=>setPrefs(p=>({...p,layout:e.target.value as Preferences["layout"]}))} style={field}><option value="comfortable">Comfortable · Rộng rãi</option><option value="compact">Compact · Gọn</option></select></label><label style={{display:"grid",gap:7,fontSize:13}}>Màu giao diện<select value={prefs.theme} onChange={e=>setPrefs(p=>({...p,theme:e.target.value}))} style={field}>{themes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div><div style={{marginTop:16,display:"flex",gap:10,flexWrap:"wrap"}}>{themes.map(t=><button key={t.id} onClick={()=>setPrefs(p=>({...p,theme:t.id}))} style={{...button,display:"flex",alignItems:"center",gap:8,borderColor:prefs.theme===t.id?"var(--blue)":"var(--line2)"}}><span style={{display:"flex",gap:3}}>{t.colors.map(c=><i key={c} style={{width:13,height:13,borderRadius:99,background:c,display:"block",border:"1px solid #ffffff33"}}/>)}</span>{t.name}</button>)}</div></div>}
  {section==="themes"&&<div style={{...panel,display:"grid",gap:12}}><h3 style={{margin:0}}>Theme Marketplace</h3><p style={{margin:0,color:"var(--muted)",fontSize:13}}>Các Theme tích hợp sẵn. Chọn Theme để đặt làm giao diện tài khoản hiện tại.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:12}}>{themes.map(t=><button key={t.id} onClick={()=>setPrefs(p=>({...p,theme:t.id}))} style={{...panel,textAlign:"left",borderColor:prefs.theme===t.id?"var(--blue)":"var(--line)"}}><div style={{height:74,borderRadius:10,background:t.colors[0],border:"1px solid var(--line)",display:"flex",alignItems:"end",padding:9,gap:6}}>{t.colors.map(c=><span key={c} style={{width:24,height:24,borderRadius:7,background:c,border:"1px solid #ffffff55"}}/>)}</div><b style={{display:"block",marginTop:9}}>{t.name}</b><small style={{color:"var(--muted)"}}>{prefs.theme===t.id?"Đang chọn":"Nhấn để áp dụng"}</small></button>)}</div></div>}
  {section==="widgets"&&<div style={{...panel,display:"grid",gap:12}}><h3 style={{margin:0}}>Widget Studio</h3><p style={{margin:0,color:"var(--muted)",fontSize:13}}>Bật hoặc tắt các tiện ích hiển thị trong Command Center.</p>{widgetList.map(([id,name])=><label key={id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"11px 0",borderBottom:"1px solid var(--line)",gap:12}}><span>{name}</span><input type="checkbox" checked={prefs.widgets.includes(id)} onChange={e=>setPrefs(p=>({...p,widgets:e.target.checked?[...p.widgets,id]:p.widgets.filter(x=>x!==id)}))} style={{width:18}}/></label>)}</div>}
  {section==="language"&&<div style={panel}><h3 style={{marginTop:0}}>Language Center</h3><p style={{color:"var(--muted)",fontSize:13}}>Lưu ngôn ngữ ưu tiên của tài khoản. Các bản dịch giao diện sẽ được mở rộng theo từng module.</p><select value={prefs.locale} onChange={e=>setPrefs(p=>({...p,locale:e.target.value as Preferences["locale"]}))} style={{...field,maxWidth:300}}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></div>}
  <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><small style={{color:"var(--muted)"}}>Mỗi tài khoản lưu cấu hình riêng trên máy chủ.</small><button className="primary" disabled={!isDirty||busy} onClick={()=>void save()}>{busy?"Đang lưu...":"Lưu tùy chỉnh"}</button></div>
 </section>;
}
