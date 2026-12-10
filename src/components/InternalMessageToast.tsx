"use client";
import {useEffect,useState} from "react";
import {MessageCircle, X} from "lucide-react";
type Notice={id:string;sender_user_id:string;sender_name:string;content:string};
export default function InternalMessageToast({onOpen}:{onOpen:()=>void}){
 const [notice,setNotice]=useState<Notice|null>(null);
 useEffect(()=>{
  let cursor:string|null=null,active=true;
  const poll=async()=>{
   try{
    const url="/api/internal/notifications"+(cursor?"?after="+encodeURIComponent(cursor):"");
    const res=await fetch(url,{cache:"no-store"});
    if(!res.ok)return;
    const data=await res.json();
    if(!active)return;
    if(data.cursor)cursor=data.cursor;
    const incoming=(data.messages||[]).filter((m:Notice)=>m.sender_user_id!==window.__mrocCurrentUserId);
    if(incoming.length)setNotice(incoming[incoming.length-1]);
   }catch{}
  };
  void poll();
  const timer=setInterval(()=>void poll(),4500);
  return()=>{active=false;clearInterval(timer);};
 },[]);
 useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(null),6000);return()=>clearTimeout(timer);},[notice]);
 if(!notice)return null;
 return <div role="status" style={{position:"fixed",top:12,left:"50%",transform:"translateX(-50%)",zIndex:10000,width:"min(560px,calc(100vw - 24px))",background:"var(--panel)",border:"1px solid var(--line2)",borderRadius:14,boxShadow:"0 16px 45px #0005",padding:13,display:"flex",gap:10,alignItems:"flex-start",animation:"mrocToastDrop .35s ease-out"}}>
  <MessageCircle size={19} style={{color:"var(--blue)",flexShrink:0,marginTop:2}}/>
  <button onClick={onOpen} style={{flex:1,minWidth:0,textAlign:"left",background:"transparent",border:0,color:"var(--text)",cursor:"pointer"}}>
   <b style={{display:"block"}}>Tin nhắn từ {notice.sender_name}</b>
   <span style={{display:"block",fontSize:13,marginTop:3,overflowWrap:"anywhere"}}>{notice.content}</span>
  </button>
  <button aria-label="Đóng thông báo" onClick={()=>setNotice(null)} style={{border:0,background:"transparent",color:"var(--muted)",cursor:"pointer"}}><X size={16}/></button>
  <style>{`@keyframes mrocToastDrop{from{opacity:0;transform:translate(-50%,-24px)}to{opacity:1;transform:translate(-50%,0)}}`}</style>
 </div>;
}
