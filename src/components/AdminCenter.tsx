"use client";

import { useCallback, useEffect, useState } from "react";
import type { Product } from "@/lib/types";

type Props = { products: Product[]; activeTab?: string; onTabChange?: (tab: string) => void; hideNavigation?: boolean };
type Row = Record<string, any>;
const box: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 12, padding: 14, background: "var(--panel)", display: "grid", gap: 10 };
const field: React.CSSProperties = { width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid var(--line2)", background: "var(--bg2)", color: "var(--text)" };
const btn: React.CSSProperties = { padding: "9px 13px", border: 0, borderRadius: 8, color: "#fff", background: "var(--blue2)", fontWeight: 700 };
const tabs = [
 ["security","Bảo mật"],["releases","Phiên bản sản phẩm"],["api","Khóa API"],["product-api-links","API Link sản phẩm"],["webhooks","Webhook"],["deliveries","Lịch sử gửi webhook"],["tasks","Lịch tự động"],
 ["groups","Nhóm giấy phép"],["categories","Danh mục sản phẩm"],["flags","Bật/tắt tính năng"],["changelog","Lịch sử cập nhật"],["approvals","Xác nhận thao tác"],["system","Tình trạng hệ thống"]
] as const;

export default function AdminCenter({ products, activeTab, onTabChange, hideNavigation = false }: Props) {
 const [localTab,setLocalTab]=useState<string>("security");
 const tab=activeTab ?? localTab;
 const changeTab=onTabChange ?? setLocalTab;
 const [rows,setRows]=useState<Row[]>([]);
 const [counts,setCounts]=useState<Record<string,number>>({});
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [form,setForm]=useState<Record<string,string>>({});
 const [secret,setSecret]=useState("");
 const [product,setProduct]=useState(products[0]?.product_id || "");
 const [selectedGroup,setSelectedGroup]=useState("");
 const [groupKeys,setGroupKeys]=useState("");
 const [groupMembers,setGroupMembers]=useState<Row[]>([]);
 const call=useCallback(async (method:string, body?:Row, view?:string)=>{
   const res=await fetch("/api/admin-center"+(view?"?view="+view:""),{method,headers:{"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
   const data=await res.json().catch(()=>({}));
   if(!res.ok) throw new Error(data.error||"Thao tác thất bại.");
   return data;
 },[]);
 const load=useCallback(async()=>{
   try {
     if(tab==="system"){const d=await call("GET",undefined,"overview");setCounts(d.counts||{});setRows([]);}
     else {const d=await call("GET",undefined,tab);setRows(d.rows||[]);}
   } catch(e){setNotice(e instanceof Error?e.message:"Không tải được dữ liệu.");}
 },[call,tab,product]);
 useEffect(()=>{void load();},[load]);
 async function submit(action:string, extra:Row={}) {
   setBusy(true);setNotice("");setSecret("");
   try {const d=await call("POST",{action,...form,...extra,product_id:product});
     if(d.secret||d.signing_secret)setSecret(d.secret||d.signing_secret);
     setNotice("Đã lưu thành công.");setForm({});await load();
   } catch(e){setNotice(e instanceof Error?e.message:"Lưu thất bại.");} finally{setBusy(false);}
 }
 async function patch(body:Row){setBusy(true);try{await call("PATCH",body);setNotice("Đã cập nhật.");await load();}catch(e){setNotice(e instanceof Error?e.message:"Cập nhật thất bại.");}finally{setBusy(false);}}
 async function selectGroup(id:string){
   setSelectedGroup(id);setGroupMembers([]);
   try{const res=await fetch("/api/admin-center/groups/"+encodeURIComponent(id)+"/keys");const d=await res.json();if(!res.ok)throw new Error(d.error||"Không tải được thành viên nhóm.");setGroupMembers(d.rows||[]);}
   catch(e){setNotice(e instanceof Error?e.message:"Không tải được thành viên nhóm.");}
 }
 async function addGroupKeys(){
   if(!selectedGroup||!groupKeys.trim())return;
   setBusy(true);
   try{const res=await fetch("/api/admin-center/groups/"+encodeURIComponent(selectedGroup)+"/keys",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({license_keys:groupKeys.split(/\r?\n|[,;]+/).map(x=>x.trim()).filter(Boolean)})});const d=await res.json();if(!res.ok)throw new Error(d.error||"Không thêm được License.");setNotice("Đã thêm "+d.added+" License vào nhóm.");setGroupKeys("");await selectGroup(selectedGroup);}
   catch(e){setNotice(e instanceof Error?e.message:"Thêm License thất bại.");}finally{setBusy(false);}
 }
 async function removeGroupKey(licenseId:string){
   if(!selectedGroup)return;
   setBusy(true);
   try{const res=await fetch("/api/admin-center/groups/"+encodeURIComponent(selectedGroup)+"/keys?license_id="+encodeURIComponent(licenseId),{method:"DELETE"});const d=await res.json();if(!res.ok)throw new Error(d.error||"Không gỡ được License.");setNotice("Đã gỡ License khỏi nhóm.");await selectGroup(selectedGroup);}
   catch(e){setNotice(e instanceof Error?e.message:"Gỡ License thất bại.");}finally{setBusy(false);}
 }
 const input=(key:string,placeholder:string,type="text")=><label style={{display:"grid",gap:6,color:"var(--text2)",fontSize:12,fontWeight:600}}>{placeholder}<input style={field} type={type} aria-label={placeholder} required={!["rate_limit_per_minute","scopes","description","notes"].includes(key)} placeholder={"Nhập "+placeholder.toLocaleLowerCase("vi-VN")} value={form[key]||""} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}/></label>;
 const productSelect=<label style={{display:"grid",gap:6,color:"var(--text2)",fontSize:12,fontWeight:600}}>Sản phẩm áp dụng<select style={field} value={product} onChange={e=>setProduct(e.target.value)}>{products.map(p=><option key={p.id} value={p.product_id}>{p.name}</option>)}</select></label>;
 const tabInfo:Record<string,{title:string;description:string}>={
  security:{title:"Nhật ký bảo mật",description:"Các sự kiện bảo mật được hệ thống ghi nhận; thông tin IP nhạy cảm không hiển thị tại đây."},
  releases:{title:"Phiên bản sản phẩm",description:"Tạo bản phát hành mới và đặt phiên bản hiện hành cho sản phẩm đã chọn."},
  api:{title:"Khóa API",description:"Tạo khóa truy cập API với giới hạn tốc độ và phạm vi quyền. Mã bí mật chỉ hiển thị một lần."},\n  "product-api-links":{title:"API Link sản phẩm",description:"Tạo API Link riêng cho từng sản phẩm. Link chỉ xác thực License Key của đúng sản phẩm và có thể thu hồi bất cứ lúc nào."},
  webhooks:{title:"Webhook",description:"Kết nối máy chủ nhận sự kiện từ MR0C. Chỉ sử dụng địa chỉ HTTPS công khai và kiểm tra bằng nút gửi thử."},
  deliveries:{title:"Lịch sử gửi Webhook",description:"Kiểm tra phản hồi HTTP, số lần thử và gửi lại các sự kiện thất bại."},
  tasks:{title:"Lịch tự động",description:"Lên lịch sao lưu, dọn dữ liệu hoặc báo cáo bằng biểu thức cron 5 trường."},
  groups:{title:"Nhóm Key",description:"Tạo nhóm để phân loại Key và thêm hoặc gỡ thành viên theo danh sách."},
  categories:{title:"Danh mục sản phẩm",description:"Tạo danh mục để tổ chức các sản phẩm trong hệ thống."},
  flags:{title:"Cờ tính năng",description:"Bật hoặc tắt cấu hình tính năng theo sản phẩm. Ứng dụng đích cần tích hợp đọc cờ này để áp dụng."},
  changelog:{title:"Lịch sử cập nhật",description:"Đăng các ghi chú phiên bản để lưu lại thay đổi của hệ thống."},
  approvals:{title:"Yêu cầu xác nhận",description:"Xem yêu cầu đang chờ duyệt, kiểm tra lý do và ghi chú trước khi chấp thuận hoặc từ chối."},
  system:{title:"Tình trạng hệ thống",description:"Số lượng bản ghi theo từng nhóm dữ liệu quản trị."}
 };
 return <section style={{display:"grid",gap:12}}>
  <div className="manager-module-heading"><div><span>MR0C / CONTROL CENTER</span><h2>{tabInfo[tab]?.title||"Trung tâm quản trị"}</h2><p>{tabInfo[tab]?.description||"Cấu hình và theo dõi các dịch vụ quản trị."}</p></div><button type="button" style={btn} disabled={busy} onClick={()=>void load()}>{busy?"Đang tải...":"Làm mới dữ liệu"}</button></div>
  {!hideNavigation && <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{tabs.map(([id,name])=><button key={id} style={{...btn,background:tab===id?"var(--blue2)":"var(--panel2)",border:"1px solid var(--line2)"}} onClick={()=>changeTab(id)}>{name}</button>)}</div>}
  {notice&&<div role="status" style={box}>{notice}{secret&&<div><b>Hãy lưu mã bí mật ngay, mã này chỉ hiển thị một lần:</b><code style={{display:"block",overflowWrap:"anywhere"}}>{secret}</code><button style={btn} onClick={()=>void navigator.clipboard.writeText(secret)}>Sao chép mã bí mật</button></div>}</div>}
  {tab==="system"&&<div style={box}><h3>Tổng quan hệ thống</h3>{Object.entries(counts).map(([k,v])=><div key={k} style={{display:"flex",justifyContent:"space-between",borderBottom:"1px solid var(--line)",padding:6}}><span>{({security_events:"Sự kiện bảo mật",product_releases:"Phiên bản",api_access_keys:"Khóa API",webhook_endpoints:"Webhook",scheduled_tasks:"Lịch tự động",license_key_groups:"Nhóm giấy phép",product_categories:"Danh mục",product_feature_flags:"Cờ tính năng",mroc_changelog:"Bản cập nhật",admin_approval_requests:"Yêu cầu duyệt"} as Record<string,string>)[k]||k}</span><b>{v}</b></div>)}</div>}
  {tab==="security"&&<div style={box}><h3>Nhật ký bảo mật</h3><p>Theo dõi các sự kiện bảo mật được hệ thống ghi nhận. Dữ liệu IP nhạy cảm không hiển thị công khai.</p>{rows.map(r=><div key={r.id} style={{borderTop:"1px solid var(--line)",paddingTop:8}}><b>{r.summary}</b><div>{r.event_type} · {r.severity} · {new Date(r.created_at).toLocaleString("vi-VN")}</div></div>)}{!rows.length&&"Chưa có sự kiện bảo mật."}</div>}
  {tab==="releases"&&<><div style={box}><h3>Thêm phiên bản sản phẩm</h3>{productSelect}{input("version","Ví dụ: 1.2.0")}{input("title","Tên bản cập nhật")}{input("notes","Nội dung cập nhật")}<button style={btn} disabled={busy} onClick={()=>void submit("create-release")}>Thêm phiên bản</button></div><div style={box}>{rows.map(r=><div key={r.id}>{r.product_id} · <b>{r.version}</b> · {r.title} {r.is_latest?"(Mới nhất)":""}</div>)}</div></>}
  {tab==="product-api-links"&&<><div style={box}><h3>Tạo API Link riêng cho sản phẩm</h3>{productSelect}<p>Quyền giới hạn: chỉ xác thực License Key của sản phẩm đã chọn. Không thể tạo, sửa, gia hạn, khóa, mở khóa, liệt kê hoặc xóa License Key.</p><button style={btn} disabled={busy||!product} onClick={()=>void submit("create-product-api-link")}>Tạo API Link</button></div><div style={box}><h3>API Link đã tạo</h3>{rows.map(r=><div key={r.id} style={{display:"grid",gap:6,borderTop:"1px solid var(--line)",paddingTop:10}}><b>{products.find(p=>p.product_id===r.product_id)?.name||r.product_id}</b><code>{r.token_prefix}</code><span>{r.status==="active"?"Đang hoạt động":"Đã thu hồi"} · Tạo: {new Date(r.created_at).toLocaleString("vi-VN")} · Dùng gần nhất: {r.last_used_at?new Date(r.last_used_at).toLocaleString("vi-VN"):"Chưa dùng"}</span>{r.status==="active"&&<button style={btn} disabled={busy} onClick={()=>void patch({action:"revoke-product-api-link",id:r.id})}>Thu hồi API Link</button>}</div>)}{!rows.length&&"Chưa có API Link."}</div></>}
  {tab==="api"&&<><div style={box}><h3>Tạo khóa API</h3>{input("name","Tên khóa API")}{input("rate_limit_per_minute","Số lượt gọi mỗi phút","number")}{input("scopes","Quyền API (mặc định products:read)")}<button style={btn} disabled={busy} onClick={()=>void submit("create-api-key")}>Tạo khóa</button><small>Quyền mặc định: products:read. Endpoint: GET /api/v1/products/PRODUCT_ID. Gửi khóa qua header x-api-key. Khóa chỉ hiển thị bí mật một lần.</small></div><div style={box}>{rows.map(r=><div key={r.id} style={{display:"flex",justifyContent:"space-between",gap:8}}><span>{r.name} · {r.key_prefix} · {r.rate_limit_per_minute} lượt/phút · {r.is_active?"Đang bật":"Đã thu hồi"}</span>{r.is_active&&<button style={btn} onClick={()=>void patch({action:"revoke-api-key",id:r.id})}>Thu hồi</button>}</div>)}</div></>}
  {tab==="webhooks"&&<><div style={box}><h3>Thêm địa chỉ nhận sự kiện</h3>{input("name","Tên webhook")}{input("endpoint_url","Địa chỉ HTTPS nhận sự kiện","url")}{input("events","Sự kiện: license.created, license.revoked, license.deleted, product.updated, release.published")}<small>Webhook gửi JSON có chữ ký HMAC SHA-256 trong header X-MR0C-Signature. Chỉ nhận máy chủ HTTPS công khai.</small><button style={btn} disabled={busy} onClick={()=>void submit("create-webhook",{events:(form.events||"").split(",").map(x=>x.trim()).filter(Boolean)})}>Tạo webhook</button></div><div style={box}>{rows.map(r=><div key={r.id}>{r.name} · {r.endpoint_url} · {r.is_active?"Đang bật":"Đang tắt"} <button style={btn} onClick={()=>void submit("test-webhook",{id:r.id})}>Gửi thử</button> <button style={btn} onClick={()=>void patch({action:"toggle-webhook",id:r.id,is_active:!r.is_active})}>Đổi trạng thái</button></div>)}</div></>}
  {tab==="deliveries"&&<div style={box}><h3>Lịch sử gửi webhook</h3>{rows.map(r=><div key={r.id} style={{borderTop:"1px solid var(--line)",paddingTop:8}}><b>{r.event_type}</b> · {r.success?"Thành công":"Thất bại"} · HTTP {r.response_status??"—"}<div>Số lần thử: {r.attempt_count} · {new Date(r.created_at).toLocaleString("vi-VN")}</div>{r.response_excerpt&&<small>{r.response_excerpt}</small>}{r.last_error&&<small>Lỗi: {r.last_error}</small>}{r.next_attempt_at&&<small>Thử lại: {new Date(r.next_attempt_at).toLocaleString("vi-VN")}</small>}{!r.success&&<button style={btn} onClick={()=>void patch({action:"retry-webhook-delivery",id:r.id})}>Thử gửi lại</button>}</div>)}{!rows.length&&"Chưa có lịch sử gửi webhook."}</div>}
  {tab==="tasks"&&<><div style={box}><h3>Tạo lịch tự động</h3>{input("name","Tên lịch") }<select style={field} value={form.task_type||"backup"} onChange={e=>setForm(v=>({...v,task_type:e.target.value}))}><option value="backup">Sao lưu</option><option value="cleanup">Dọn dữ liệu</option><option value="report">Báo cáo</option></select>{input("schedule","Lịch chạy dạng cron, ví dụ 0 2 * * *")}<button style={btn} onClick={()=>void submit("create-task")}>Lưu lịch</button><small>Bộ lập lịch chạy theo múi giờ Asia/Ho_Chi_Minh. Trên Vercel Hobby, worker tự chạy mỗi ngày lúc 00:00 UTC (07:00 giờ Việt Nam). Muốn chạy thường xuyên hơn, cần Vercel Pro hoặc scheduler ngoài gọi /api/cron bằng CRON_SECRET. Hỗ trợ sao lưu, dọn nhật ký cũ và tạo báo cáo.</small></div><div style={box}>{rows.map(r=><div key={r.id} style={{borderTop:"1px solid var(--line)",paddingTop:8}}><b>{r.name}</b> · {r.task_type} · {r.schedule} · {r.is_active?"Đang bật":"Đang tắt"}<div>Lần chạy gần nhất: {r.last_run_at?new Date(r.last_run_at).toLocaleString("vi-VN"):"Chưa chạy"} · Tiếp theo: {r.next_run_at?new Date(r.next_run_at).toLocaleString("vi-VN"):"Chưa lên lịch"} · Trạng thái: {r.last_status||"Chưa chạy"}</div><button style={btn} onClick={()=>void patch({action:"toggle-task",id:r.id,is_active:!r.is_active})}>{r.is_active?"Tắt lịch":"Bật lịch"}</button></div>)}</div></>}
  {tab==="groups"&&<><div style={box}><h3>Tạo nhóm giấy phép</h3>{input("name","Tên nhóm")}{input("description","Mô tả nhóm")}<button style={btn} onClick={()=>void submit("create-group")}>Tạo nhóm</button></div><div style={box}>{rows.map(r=><div key={r.id} style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><span><b>{r.name}</b> · {r.description}</span><button style={btn} onClick={()=>void selectGroup(r.id)}>Quản lý License</button></div>)}
   {selectedGroup&&<div style={{display:"grid",gap:8,borderTop:"1px solid var(--line)",paddingTop:12}}><b>Thành viên nhóm đã chọn</b><textarea style={field} rows={3} value={groupKeys} onChange={e=>setGroupKeys(e.target.value)} placeholder="Dán License Key, mỗi dòng một key"/><button style={btn} disabled={busy||!groupKeys.trim()} onClick={()=>void addGroupKeys()}>Thêm License vào nhóm</button>{groupMembers.map(m=>{const k=Array.isArray(m.license_keys)?m.license_keys[0]:m.license_keys;return <div key={m.license_id} style={{display:"flex",justifyContent:"space-between",gap:8}}><code>{k?.key||m.license_id}</code><button style={btn} disabled={busy} onClick={()=>void removeGroupKey(m.license_id)}>Gỡ</button></div>;})}{!groupMembers.length&&"Nhóm chưa có License nào."}</div>}
  </div></>}
  {tab==="categories"&&<><div style={box}><h3>Tạo danh mục sản phẩm</h3>{input("name","Tên danh mục")}{input("description","Mô tả")}<button style={btn} onClick={()=>void submit("create-category")}>Tạo danh mục</button></div><div style={box}>{rows.map(r=><div key={r.id}>{r.name} · {r.description}</div>)}</div></>}
  {tab==="flags"&&<div style={box}><h3>Bật/tắt tính năng theo sản phẩm</h3>{productSelect}<p>Chức năng này lưu cấu hình cờ tính năng cho từng sản phẩm. Chỉ có hiệu lực khi ứng dụng sản phẩm có tích hợp đọc cờ này.</p>{["download","updates","custom_skin","experimental"].map(k=><label key={k} style={{display:"flex",justifyContent:"space-between"}}>{({download:"Tải xuống",updates:"Cập nhật",custom_skin:"Giao diện tùy chỉnh",experimental:"Tính năng thử nghiệm"} as Record<string,string>)[k]}<input type="checkbox" checked={Boolean(rows.find(r=>r.product_id===product&&r.flag_key===k)?.is_enabled)} onChange={e=>void patch({action:"toggle-feature",product_id:product,flag_key:k,label:k,is_enabled:e.target.checked})}/></label>)}</div>}
  {tab==="changelog"&&<><div style={box}><h3>Đăng bản cập nhật</h3>{input("version","Phiên bản")}{input("title","Tiêu đề")}{input("content","Nội dung cập nhật")}<button style={btn} onClick={()=>void submit("create-changelog")}>Đăng cập nhật</button></div><div style={box}>{rows.map(r=><div key={r.id}><b>{r.version} · {r.title}</b><p>{r.content}</p></div>)}</div></>}
  {tab==="approvals"&&<div style={box}><h3>Yêu cầu xác nhận thao tác</h3>{rows.map(r=><div key={r.id} style={{borderTop:"1px solid var(--line)",paddingTop:8}}><b>{r.summary}</b> · {r.status}<div>{r.requester_name||"Owner"} · {r.requester_role||"manager_owner"}</div>{r.request_note&&<p>{r.request_note}</p>}{r.rejection_reason&&<p style={{color:"#fca5a5"}}>Lý do từ chối: {r.rejection_reason}</p>}{r.review_note&&<p>Ghi chú duyệt: {r.review_note}</p>}<div>{r.status==="pending"&&<><button style={btn} onClick={()=>void patch({action:"review-approval",id:r.id,status:"approved",reason:window.prompt("Ghi chú duyệt (có thể để trống):")||""})}>Chấp thuận</button> <button style={btn} onClick={()=>{const reason=window.prompt("Nhập lý do từ chối (bắt buộc):");if(reason?.trim())void patch({action:"review-approval",id:r.id,status:"rejected",reason:reason.trim()});else setNotice("Cần nhập lý do từ chối.");}}>Từ chối</button></>}</div></div>)}{!rows.length&&"Chưa có yêu cầu chờ duyệt."}</div>}
 </section>;
}
