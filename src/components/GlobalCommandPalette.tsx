"use client";
import {useEffect,useMemo,useState} from "react";
type Entry={label:string;detail:string;tab:string};
const entries:Entry[]=[
{label:"Tổng quan / Danh sách License",detail:"Quản lý giấy phép",tab:"keys"},
{label:"Sản phẩm",detail:"Danh mục sản phẩm",tab:"products"},
{label:"Quản lý thiết bị",detail:"Thiết bị đã kích hoạt",tab:"devices"},
{label:"Tạo License hàng loạt",detail:"Công cụ cấp phép",tab:"bulk"},
{label:"Quản lý liên kết rút gọn",detail:"Shortlink",tab:"shortlinks"},
{label:"Quản lí link getkey",detail:"Kho GetKey",tab:"getkey"},
{label:"Công cụ quản trị",detail:"Trung tâm quản trị",tab:"admin"},
{label:"Hướng dẫn tích hợp",detail:"Tài liệu",tab:"guide"},
{label:"MR0C Workspace",detail:"Multi-Workspace, Thông báo, Kanban, Image Library, Checklist",tab:"workspace"},
{label:"Plugin Marketplace",detail:"Cài đặt gói tính năng MR0C",tab:"plugins"},
{label:"Database Explorer",detail:"Cấu trúc database chỉ đọc",tab:"database"},
{label:"System Health Score",detail:"Điểm sức khỏe hệ thống",tab:"governance"},
{label:"Expansion Center",detail:"Khách hàng, sổ thanh toán, sự cố, thử nghiệm, CMS, API Playground, Data Quality",tab:"expansion"}
];
export default function GlobalCommandPalette({onNavigate}:{onNavigate:(tab:any)=>void}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[index,setIndex]=useState(0);
 const found=useMemo(()=>entries.filter(x=>(x.label+" "+x.detail).toLowerCase().includes(query.toLowerCase())),[query]);
 useEffect(()=>{const fn=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setOpen(v=>!v);setQuery("");setIndex(0);}if(e.key==="Escape")setOpen(false);if(open&&e.key==="ArrowDown"){e.preventDefault();setIndex(v=>Math.min(v+1,found.length-1));}if(open&&e.key==="ArrowUp"){e.preventDefault();setIndex(v=>Math.max(0,v-1));}if(open&&e.key==="Enter"&&found[index]){e.preventDefault();onNavigate(found[index].tab);setOpen(false);}};window.addEventListener("keydown",fn);return()=>window.removeEventListener("keydown",fn);},[open,found,index,onNavigate]);
 if(!open)return null;
 return <div role="dialog" aria-modal="true" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}} style={{position:"fixed",inset:0,zIndex:2000,background:"rgba(0,0,0,.72)",backdropFilter:"blur(9px)",display:"grid",placeItems:"start center",padding:"12vh 16px 20px"}}><div style={{width:"min(620px,100%)",background:"var(--panel)",border:"1px solid var(--line2)",borderRadius:18,padding:14,boxShadow:"0 24px 90px rgba(0,0,0,.55)"}}><input autoFocus value={query} onChange={e=>{setQuery(e.target.value);setIndex(0);}} placeholder="Tìm trang hoặc chức năng..." style={{width:"100%",padding:14,borderRadius:10,border:"1px solid var(--line2)",background:"var(--bg2)",color:"var(--text)",fontSize:16}}/><div style={{display:"grid",gap:6,marginTop:10,maxHeight:"55vh",overflowY:"auto"}}>{found.map((x,i)=><button key={x.tab} onMouseEnter={()=>setIndex(i)} onClick={()=>{onNavigate(x.tab);setOpen(false);}} style={{textAlign:"left",padding:12,borderRadius:9,border:"1px solid "+(i===index?"var(--blue)":"var(--line)"),background:i===index?"rgba(109,140,255,.15)":"var(--panel2)",color:"var(--text)"}}><b>{x.label}</b><small style={{display:"block",color:"var(--muted)"}}>{x.detail}</small></button>)}{!found.length&&<div style={{padding:12,color:"var(--muted)"}}>Không tìm thấy kết quả.</div>}</div><small style={{display:"block",padding:"10px 4px 0",color:"var(--muted)"}}>↑ ↓ để chọn · Enter để mở · Esc để đóng</small></div></div>;
}