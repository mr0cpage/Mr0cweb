"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Users, ShieldCheck, UserCog, Code2, BriefcaseBusiness, BookOpen,
  Settings2, Plus, Search, Download, Trash2, Copy, ArrowLeft, WandSparkles,
  BadgeCheck, FileJson, Regex, Clock3, Palette, FileText, GitCompare,
  Fingerprint, Binary, Globe2, Database, Gift, ShoppingCart, Receipt,
  CalendarDays, Languages, Image, Link2, Network, Archive, Sparkles
} from "lucide-react";

type ModuleDef = { id: string; name: string; group: string; description: string; fields: string[] };
const MODULES: ModuleDef[] = [
  {id:"accounts",name:"Multi-Account Switcher",group:"Tài khoản",description:"Lưu danh sách hồ sơ đăng nhập để chuyển nhanh.",fields:["Tên tài khoản","Ghi chú"]},
  {id:"login-map",name:"Login History Map",group:"Tài khoản",description:"Ghi chú vị trí và thiết bị của các lần đăng nhập.",fields:["Thiết bị","Khu vực","Thời điểm","Ghi chú"]},
  {id:"trusted-devices",name:"Trusted Devices",group:"Tài khoản",description:"Danh sách thiết bị cá nhân được đánh dấu tin cậy.",fields:["Tên thiết bị","Mã nhận diện","Ghi chú"]},
  {id:"sessions",name:"Session Control",group:"Tài khoản",description:"Theo dõi phiên làm việc do bạn ghi nhận.",fields:["Tên phiên","Thiết bị","Trạng thái"]},
  {id:"notes",name:"Personal Notes",group:"Tài khoản",description:"Ghi chú riêng trong trình duyệt hiện tại.",fields:["Tiêu đề","Nội dung"]},
  {id:"badges",name:"Profile Badge Studio",group:"Tài khoản",description:"Danh hiệu tài khoản được xác định từ vai trò hệ thống.",fields:[]},
  {id:"layout",name:"Personal Dashboard Layout",group:"Tài khoản",description:"Lưu bố cục bảng điều khiển yêu thích.",fields:["Tên bố cục","Mô tả"]},
  {id:"json",name:"JSON Formatter",group:"Công cụ",description:"Định dạng, kiểm tra và thu gọn JSON.",fields:[]},
  {id:"regex",name:"Regex Laboratory",group:"Công cụ",description:"Thử biểu thức chính quy trên văn bản mẫu.",fields:[]},
  {id:"cron",name:"Cron Expression Builder",group:"Công cụ",description:"Tạo và giải thích biểu thức cron cơ bản.",fields:[]},
  {id:"color",name:"Color Studio",group:"Công cụ",description:"Chọn màu, xem mã HEX và RGB.",fields:[]},
  {id:"markdown",name:"Markdown Previewer",group:"Công cụ",description:"Soạn nội dung Markdown và xem trước dạng văn bản.",fields:[]},
  {id:"diff",name:"Diff Viewer",group:"Công cụ",description:"So sánh hai phiên bản văn bản.",fields:[]},
  {id:"uuid",name:"UUID Generator",group:"Công cụ",description:"Tạo mã định danh ngẫu nhiên.",fields:[]},
  {id:"base64",name:"Base64 Studio",group:"Công cụ",description:"Mã hóa và giải mã Base64 văn bản.",fields:[]},
  {id:"timezone",name:"Timezone Converter",group:"Công cụ",description:"Xem thời gian tại các múi giờ.",fields:[]},
  {id:"sql",name:"SQL Query Notebook",group:"Công cụ",description:"Lưu các đoạn SQL mẫu và ghi chú; không tự chạy truy vấn.",fields:["Tên truy vấn","SQL","Ghi chú"]},
  {id:"affiliate",name:"Affiliate Program",group:"Kinh doanh",description:"Theo dõi đối tác giới thiệu và mã giới thiệu.",fields:["Tên đối tác","Mã giới thiệu","Tỷ lệ hoa hồng","Trạng thái"]},
  {id:"coupons",name:"Coupon Studio",group:"Kinh doanh",description:"Quản lý mã giảm giá và điều kiện sử dụng.",fields:["Mã coupon","Giá trị giảm","Hạn dùng","Trạng thái"]},
  {id:"storefront",name:"Gift Storefront",group:"Kinh doanh",description:"Danh mục quà tặng và nội dung giới thiệu.",fields:["Tên quà","Mô tả","Giá trị"]},
  {id:"orders",name:"Order Management",group:"Kinh doanh",description:"Theo dõi đơn hàng và trạng thái xử lý.",fields:["Mã đơn","Khách hàng","Tổng tiền","Trạng thái"]},
  {id:"invoices",name:"Invoice Designer",group:"Kinh doanh",description:"Lưu thông tin hóa đơn và nội dung thanh toán.",fields:["Số hóa đơn","Khách hàng","Số tiền","Ngày lập"]},
  {id:"commission",name:"Commission Calculator",group:"Kinh doanh",description:"Tính hoa hồng theo doanh thu và tỷ lệ.",fields:[]},
  {id:"subscriptions",name:"Subscription Plans",group:"Kinh doanh",description:"Lập danh mục gói dịch vụ và chu kỳ.",fields:["Tên gói","Giá","Chu kỳ","Mô tả"]},
  {id:"catalog",name:"Digital Product Catalog",group:"Kinh doanh",description:"Danh mục sản phẩm số và thông tin phát hành.",fields:["Tên sản phẩm","Mã sản phẩm","Mô tả","Phiên bản"]},
  {id:"forum",name:"Community Forum",group:"Cộng đồng",description:"Bảng chủ đề cộng đồng lưu cục bộ.",fields:["Tiêu đề","Nội dung","Chuyên mục"]},
  {id:"knowledge",name:"Knowledge Base",group:"Cộng đồng",description:"Thư viện bài hướng dẫn và câu trả lời.",fields:["Tiêu đề","Nội dung","Từ khóa"]},
  {id:"changelog",name:"Changelog Timeline",group:"Cộng đồng",description:"Ghi lại các thay đổi theo phiên bản.",fields:["Phiên bản","Ngày","Nội dung"]},
  {id:"polls",name:"Poll Center",group:"Cộng đồng",description:"Tạo câu hỏi khảo sát và lưu kết quả ghi nhận.",fields:["Câu hỏi","Các lựa chọn","Kết quả"]},
  {id:"events",name:"Event Calendar",group:"Cộng đồng",description:"Lịch sự kiện và mốc thời gian.",fields:["Tên sự kiện","Ngày","Địa điểm","Ghi chú"]},
  {id:"achievements",name:"Achievement System",group:"Cộng đồng",description:"Danh sách thành tích và điều kiện đạt.",fields:["Tên thành tích","Điều kiện","Biểu tượng"]},
  {id:"gallery",name:"User Gallery",group:"Cộng đồng",description:"Danh mục ảnh và liên kết tác phẩm.",fields:["Tên tác phẩm","URL ảnh","Tác giả"]},
  {id:"translation",name:"Translation Studio",group:"Cộng đồng",description:"Bảng thuật ngữ và bản dịch đa ngôn ngữ.",fields:["Từ gốc","Ngôn ngữ","Bản dịch"]},
  {id:"sign",name:"Document Sign Center",group:"Dữ liệu",description:"Theo dõi tài liệu chờ xác nhận; không thay chữ ký điện tử pháp lý.",fields:["Tên tài liệu","Người xác nhận","Trạng thái","Ghi chú"]},
  {id:"assets",name:"Asset Versioning",group:"Dữ liệu",description:"Theo dõi phiên bản và nguồn gốc tài nguyên.",fields:["Tên tài nguyên","Phiên bản","Nguồn","Ghi chú"]},
  {id:"retention",name:"Data Retention Rules",group:"Dữ liệu",description:"Ghi lại chính sách lưu trữ dữ liệu.",fields:["Tên dữ liệu","Thời hạn lưu","Quy tắc"]},
  {id:"import",name:"Import Mapping Studio",group:"Dữ liệu",description:"Ánh xạ cột dữ liệu nguồn sang trường đích.",fields:[]},
  {id:"duplicates",name:"Duplicate Finder",group:"Dữ liệu",description:"Tìm các dòng trùng lặp trong danh sách văn bản.",fields:[]},
  {id:"relations",name:"Data Relationship Visualizer",group:"Dữ liệu",description:"Ghi chú quan hệ giữa các bảng hoặc đối tượng.",fields:["Đối tượng A","Quan hệ","Đối tượng B"]}
];

type Entry = {id:string; values:Record<string,string>; createdAt:string};
const STORAGE_KEY = "mroc-feature-suite-v1";
const GROUPS = ["Tài khoản","Công cụ","Kinh doanh","Cộng đồng","Dữ liệu"];

export default function FeatureSuite({ role = "subadmin" }: { role?: string }) {
  const [records,setRecords] = useState<Record<string,Entry[]>>({});
  const [active,setActive] = useState<string|null>(null);
  const [search,setSearch] = useState("");
  const [draft,setDraft] = useState<Record<string,string>>({});
  const [notice,setNotice] = useState("");
  const [jsonText,setJsonText] = useState('{"hello":"MR0C"}');
  const [regexText,setRegexText] = useState("MR0C-1234");
  const [regexPattern,setRegexPattern] = useState("MR0C-[A-Z0-9]+");
  const [cronText,setCronText] = useState("0 9 * * 1-5");
  const [color,setColor] = useState("#7c3aed");
  const [markdown,setMarkdown] = useState("# MR0C\n\nViết nội dung **Markdown** tại đây.");
  const [leftDiff,setLeftDiff] = useState("Phiên bản cũ\nDòng giữ nguyên\nDòng cũ");
  const [rightDiff,setRightDiff] = useState("Phiên bản mới\nDòng giữ nguyên\nDòng mới");
  const [base64Text,setBase64Text] = useState("");
  const [base64Result,setBase64Result] = useState("");
  const [commissionAmount,setCommissionAmount] = useState("1000000");
  const [commissionRate,setCommissionRate] = useState("10");
  const [importHeaders,setImportHeaders] = useState("name,email,license");
  const [importTargets,setImportTargets] = useState("Tên,Email,License");
  const [duplicateText,setDuplicateText] = useState("");
  const [generatedUuid,setGeneratedUuid] = useState("");

  useEffect(()=>{ try { const raw=localStorage.getItem(STORAGE_KEY); if(raw) setRecords(JSON.parse(raw)); } catch { setNotice("Không đọc được dữ liệu cũ trong trình duyệt."); } finally { setStorageReady(true); } },[]);
  useEffect(()=>{ if(!storageReady)return; try { localStorage.setItem(STORAGE_KEY,JSON.stringify(records)); } catch { setNotice("Không thể lưu thêm dữ liệu vào trình duyệt."); } },[records,storageReady]);

  const [storageReady,setStorageReady] = useState(false);\n  const current = MODULES.find(m=>m.id===active) || null;\n  const currentFields = current ? (current.fields.length ? current.fields : ["Tên mục","Mô tả","Nhãn"]) : [];
  const filtered = MODULES.filter(m=>(m.name+" "+m.description+" "+m.group).toLowerCase().includes(search.toLowerCase()));
  const roleLabel = role === "owner" ? "CHỦ SV" : role === "manager_owner" ? "OWNER" : role === "admin" ? "ADMIN" : "MODDER";
  const roleColor = role === "owner" ? "#d97706" : role === "manager_owner" ? "#7c3aed" : role === "admin" ? "#2563eb" : "#0f766e";

  function saveRecord() {
    if(!current) return;
    const fields = current.fields.length ? current.fields : ["Tên mục","Mô tả","Nhãn"];
    const values = Object.fromEntries(fields.map(f=>[f,draft[f]||""]));
    if(fields.some(f=>!values[f].trim())) { setNotice("Hãy điền đầy đủ các trường."); return; }
    const entry:Entry={id:globalThis.crypto?.randomUUID?.() || String(Date.now()),values,createdAt:new Date().toISOString()};
    setRecords(prev=>({...prev,[current.id]:[entry,...(prev[current.id]||[])]}));
    setDraft({}); setNotice("Đã lưu vào trình duyệt này.");
  }
  function removeRecord(moduleId:string,id:string) { setRecords(prev=>({...prev,[moduleId]:(prev[moduleId]||[]).filter(x=>x.id!==id)})); }
  function exportData() {
    const blob=new Blob([JSON.stringify(records,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="mroc-feature-suite.json"; a.click(); URL.revokeObjectURL(url);
  }
  function copy(value:string) { void navigator.clipboard?.writeText(value); setNotice("Đã sao chép."); }
  function encode64() { try { setBase64Result(btoa(unescape(encodeURIComponent(base64Text)))); } catch { setBase64Result("Không thể mã hóa văn bản này."); } }
  function decode64() { try { setBase64Result(decodeURIComponent(escape(atob(base64Text)))); } catch { setBase64Result("Chuỗi Base64 không hợp lệ."); } }
  const duplicateLines = useMemo(()=>{const lines=duplicateText.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const seen=new Set<string>();const dup=new Set<string>();for(const line of lines){if(seen.has(line))dup.add(line);seen.add(line);}return [...dup];},[duplicateText]);
  const diffLines = useMemo(()=>{const a=leftDiff.split(/\r?\n/),b=rightDiff.split(/\r?\n/);return {a,b};},[leftDiff,rightDiff]);

  return <section style={{display:"grid",gap:16}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",padding:16,border:"1px solid var(--line)",borderRadius:16,background:"var(--panel)"}}>
      <div><p className="eyebrow">MR0C · EXPANSION</p><h2 style={{margin:"4px 0"}}>Feature Suite</h2><p className="muted" style={{margin:0}}>39 tiện ích mở rộng · dữ liệu cá nhân lưu trên thiết bị hiện tại.</p></div>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><span style={{padding:"7px 12px",borderRadius:999,background:roleColor,color:"white",fontWeight:800,fontSize:12}}><BadgeCheck size={14} style={{display:"inline",verticalAlign:"-2px",marginRight:5}}/>{roleLabel}</span><button className="plain" type="button" onClick={exportData}><Download size={15}/> Xuất dữ liệu</button></div>
    </header>
    <div style={{padding:12,border:"1px solid var(--line)",borderRadius:12,fontSize:13,display:"grid",gap:5}}><b>Phạm vi hoạt động</b><span>Dữ liệu được lưu trong trình duyệt của thiết bị này, không tự đồng bộ sang tài khoản hoặc thiết bị khác. Dùng <b>Xuất dữ liệu</b> để sao lưu JSON.</span><span>Các tiện ích ghi chú là sổ theo dõi cá nhân, không tự thao tác lên hệ thống License, đơn hàng hoặc tài khoản thật. Không lưu mật khẩu hay thông tin bí mật tại đây.</span></div>
    {notice && <p role="status" className="muted" style={{margin:0}}>{notice}</p>}
    {current ? <div style={{display:"grid",gap:14}}>
      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}><button className="plain" type="button" onClick={()=>{setActive(null);setNotice("");}}><ArrowLeft size={15}/> Tất cả module</button><div><h3 style={{margin:0}}>{current.name}</h3><p className="muted" style={{margin:0}}>{current.description}</p></div></div>
      {current.id==="badges" ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10}}>
        {[["CHỦ SV","#d97706","Quyền server owner"],["OWNER","#7c3aed","Tài khoản Owner"],["ADMIN","#2563eb","Vai trò Admin"],["MODDER","#0f766e","Tài khoản Modder"]].map(([label,bg,desc])=><div key={label} style={{padding:18,border:"1px solid var(--line)",borderRadius:14}}><span style={{display:"inline-block",padding:"7px 12px",borderRadius:999,background:bg,color:"white",fontWeight:800}}>{label}</span><p className="muted">{desc}</p></div>)}
        <p className="muted" style={{gridColumn:"1/-1"}}>Danh hiệu của tài khoản hiện tại được lấy từ quyền hệ thống, không thể tự chọn hoặc tự nâng cấp. Danh sách mẫu hiển thị đủ bốn cấp; quyền Admin sẽ được nhận diện khi hệ thống cấp vai trò admin riêng.</p>
      </div> : null}
      {current.id==="json" ? <div style={{display:"grid",gap:8}}><textarea rows={9} value={jsonText} onChange={e=>setJsonText(e.target.value)}/><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary" onClick={()=>{try{setJsonText(JSON.stringify(JSON.parse(jsonText),null,2));setNotice("JSON hợp lệ.");}catch(e){setNotice(e instanceof Error?e.message:"JSON không hợp lệ.");}}}>Format & Validate</button><button className="plain" onClick={()=>{try{setJsonText(JSON.stringify(JSON.parse(jsonText)));setNotice("Đã thu gọn JSON.");}catch(e){setNotice(e instanceof Error?e.message:"JSON không hợp lệ.");}}}>Minify</button><button className="plain" onClick={()=>copy(jsonText)}>Copy</button></div></div> : null}
      {current.id==="regex" ? <div style={{display:"grid",gap:8}}><input value={regexPattern} onChange={e=>setRegexPattern(e.target.value)} placeholder="Regex"/><textarea rows={5} value={regexText} onChange={e=>setRegexText(e.target.value)}/><p>{(()=>{try{return "Kết quả: "+(new RegExp(regexPattern,"g").test(regexText)?"Có khớp":"Không khớp");}catch(e){return e instanceof Error?e.message:"Regex không hợp lệ";}})()}</p></div> : null}
      {current.id==="cron" ? <div style={{display:"grid",gap:8}}><input value={cronText} onChange={e=>setCronText(e.target.value)}/><p className="muted">{cronText.trim().split(/\s+/).length===5?"Biểu thức có đủ 5 trường cron (phút, giờ, ngày, tháng, thứ). Hãy xác nhận múi giờ và lịch chạy trước khi sử dụng.":"Cron cơ bản cần 5 trường cách nhau bằng dấu cách."}</p></div> : null}
      {current.id==="color" ? <div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}><input type="color" value={color} onChange={e=>setColor(e.target.value)} style={{width:80,height:60}}/><code>{color.toUpperCase()}</code><button className="plain" onClick={()=>copy(color.toUpperCase())}>Copy HEX</button><span>{(()=>{const n=parseInt(color.slice(1),16);return "RGB("+((n>>16)&255)+", "+((n>>8)&255)+", "+(n&255)+")";})()}</span></div> : null}
      {current.id==="markdown" ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:10}}><textarea rows={12} value={markdown} onChange={e=>setMarkdown(e.target.value)}/><pre style={{whiteSpace:"pre-wrap",padding:12,border:"1px solid var(--line)",borderRadius:10,margin:0}}>{markdown.replace(/^# (.*)$/gm,"$1\n").replace(/\*\*(.*?)\*\*/g,"$1")}</pre></div> : null}
      {current.id==="diff" ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:10}}><textarea rows={9} value={leftDiff} onChange={e=>setLeftDiff(e.target.value)}/><textarea rows={9} value={rightDiff} onChange={e=>setRightDiff(e.target.value)}/><div style={{gridColumn:"1/-1",padding:12,border:"1px solid var(--line)",borderRadius:10}}><b>So sánh từng dòng</b>{Array.from({length:Math.max(diffLines.a.length,diffLines.b.length)},(_,i)=><div key={i} style={{fontFamily:"monospace",fontSize:12,color:diffLines.a[i]===diffLines.b[i]?"inherit":"#d97706"}}>{diffLines.a[i]===diffLines.b[i]?"  ":"− "}{diffLines.a[i]||""} <span style={{color:"#16a34a"}}>{diffLines.a[i]===diffLines.b[i]?"":" + "+(diffLines.b[i]||"")}</span></div>)}</div></div> : null}
      {current.id==="uuid" ? <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary" onClick={()=>setGeneratedUuid(globalThis.crypto?.randomUUID?.()||"Crypto API không khả dụng")}>Generate UUID</button><code>{generatedUuid||"Chưa tạo mã"}</code>{generatedUuid&&<button className="plain" onClick={()=>copy(generatedUuid)}>Copy</button>}</div> : null}
      {current.id==="base64" ? <div style={{display:"grid",gap:8}}><textarea rows={5} value={base64Text} onChange={e=>setBase64Text(e.target.value)}/><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary" onClick={encode64}>Encode</button><button className="plain" onClick={decode64}>Decode</button></div><pre style={{whiteSpace:"pre-wrap"}}>{base64Result}</pre><button className="plain" onClick={()=>copy(base64Result)}>Copy result</button></div> : null}
      {current.id==="timezone" ? <div style={{display:"grid",gap:8}}>{["Asia/Ho_Chi_Minh","Asia/Tokyo","Europe/London","America/New_York","UTC"].map(tz=><p key={tz} style={{margin:0}}><b>{tz}</b> · {new Intl.DateTimeFormat("vi-VN",{dateStyle:"full",timeStyle:"medium",timeZone:tz}).format(new Date())}</p>)}</div> : null}
      {current.id==="commission" ? <div style={{display:"grid",gap:8,maxWidth:420}}><label>Doanh thu<input type="number" value={commissionAmount} onChange={e=>setCommissionAmount(e.target.value)}/></label><label>Tỷ lệ (%)<input type="number" value={commissionRate} onChange={e=>setCommissionRate(e.target.value)}/></label><h3>{(Math.max(0,Number(commissionAmount))*Math.max(0,Number(commissionRate))/100).toLocaleString("vi-VN")} ₫</h3></div> : null}
      {current.id==="duplicates" ? <div style={{display:"grid",gap:8}}><textarea rows={8} value={duplicateText} onChange={e=>setDuplicateText(e.target.value)} placeholder="Mỗi dòng một giá trị..."/><b>{duplicateLines.length} giá trị trùng</b><pre style={{whiteSpace:"pre-wrap"}}>{duplicateLines.join("\n")||"Không có dòng trùng."}</pre></div> : null}
      {current.id==="import" ? <div style={{display:"grid",gap:8}}><label>Cột nguồn (phân cách bằng dấu phẩy)<input value={importHeaders} onChange={e=>setImportHeaders(e.target.value)}/></label><label>Trường đích (theo cùng thứ tự)<input value={importTargets} onChange={e=>setImportTargets(e.target.value)}/></label><pre>{JSON.stringify(Object.fromEntries(importHeaders.split(",").map((h,i)=>[h.trim(),importTargets.split(",")[i]?.trim()||""])),null,2)}</pre></div> : null}
      {currentFields.length>0 && <div style={{display:"grid",gap:8,maxWidth:760}}><h4 style={{margin:"8px 0 0"}}>Thêm mục mới</h4>{currentFields.map(f=><label key={f}>{f}{f==="Nội dung"||f==="SQL"||f==="Ghi chú"||f==="Mô tả"?<textarea rows={3} value={draft[f]||""} onChange={e=>setDraft(p=>({...p,[f]:e.target.value}))}/>:<input value={draft[f]||""} onChange={e=>setDraft(p=>({...p,[f]:e.target.value}))}/>}</label>)}<button className="primary" onClick={saveRecord}><Plus size={15}/> Lưu mục</button></div>}
      {(records[current.id]||[]).length>0 && <div style={{display:"grid",gap:8}}><h4 style={{margin:"8px 0 0"}}>Dữ liệu đã lưu ({records[current.id].length})</h4>{records[current.id].map(row=><article key={row.id} style={{padding:12,border:"1px solid var(--line)",borderRadius:10,display:"flex",justifyContent:"space-between",gap:12}}><div>{Object.entries(row.values).map(([k,v])=><p key={k} style={{margin:"2px 0",overflowWrap:"anywhere"}}><b>{k}:</b> {v}</p>)}</div><button className="plain" aria-label="Xóa" onClick={()=>removeRecord(current.id,row.id)}><Trash2 size={15}/></button></article>)}</div>}
      {current.fields.length===0 && !["badges","json","regex","cron","color","markdown","diff","uuid","base64","timezone","commission","duplicates","import"].includes(current.id) && <p className="muted">Có thể tạo, lưu, xuất và xóa mục ghi chú trong module này. Dữ liệu chỉ nằm trên trình duyệt hiện tại.</p>}
    </div> : <><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><div style={{position:"relative",flex:"1 1 240px"}}><Search size={16} style={{position:"absolute",left:10,top:12}}/><input style={{paddingLeft:34}} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tìm module..."/></div><span className="muted">{filtered.length} module</span></div>
      {GROUPS.map(group=><div key={group} style={{display:"grid",gap:9}}><h3 style={{margin:"8px 0 0"}}>{group}</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10}}>{filtered.filter(m=>m.group===group).map(m=><button key={m.id} type="button" onClick={()=>{setActive(m.id);setDraft({});setNotice("");}} style={{textAlign:"left",padding:14,border:"1px solid var(--line)",borderRadius:12,background:"var(--panel)",color:"inherit",cursor:"pointer",display:"grid",gap:6}}><b>{m.name}</b><span className="muted" style={{fontSize:12,lineHeight:1.45}}>{m.description}</span><span style={{fontSize:11,opacity:.75}}>{m.fields.length?((records[m.id]||[]).length+" mục đã lưu"):"Mở công cụ"}</span></button>)}</div></div>)}
    </>}
  </section>;
}
