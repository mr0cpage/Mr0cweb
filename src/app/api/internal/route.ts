import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function jsonError(message:string,status=400){return NextResponse.json({error:message},{status});}
function textValue(v:unknown,max:number){return typeof v==="string"?v.trim().slice(0,max):"";}

export async function GET(){
  const gate=await requireAdmin("chat.use");
  if(gate.response)return gate.response;
  const db=gate.admin!.db;
  const [{data:messages,error},{data:accounts, error:accountsError},{data:ownerAccounts,error:ownerAccountsError}] = await Promise.all([
    db.from("manager_chat_messages").select("*").order("created_at",{ascending:false}).limit(150),
    db.from("manager_subaccounts").select("user_id,username,admin_tag,display_name,avatar_url,active").eq("active",true).order("display_name"),
    db.from("manager_owner_accounts").select("user_id,username,admin_tag,display_name,avatar_url,active").eq("active",true).order("display_name")
  ]);
  if(error||accountsError||ownerAccountsError)return jsonError((error||accountsError||ownerAccountsError)!.message,500);
  const orderedMessages=(messages||[]).reverse();
  const ids=orderedMessages.map(m=>m.id);
  const [{data:polls},{data:options},{data:votes}] = await Promise.all([
    db.from("manager_chat_polls").select("*").in("message_id",ids.length?ids:["00000000-0000-0000-0000-000000000000"]),
    db.from("manager_chat_poll_options").select("*"),
    db.from("manager_chat_poll_votes").select("poll_id,option_id,user_id")
  ]);
  const pollIds=(polls||[]).map(p=>p.id);
  const pollData=(polls||[]).map(p=>({...p,options:(options||[]).filter(o=>o.poll_id===p.id),votes:(votes||[]).filter(v=>v.poll_id===p.id)}));
  const enriched=await Promise.all(orderedMessages.map(async m=>{
    let attachment_url=null;
    if(m.attachment_path){const signed=await db.storage.from("admin-chat-media").createSignedUrl(m.attachment_path,3600);attachment_url=signed.data?.signedUrl||null;}
    return {...m,attachment_url,poll:pollData.find(p=>p.message_id===m.id)||null};
  }));
  const currentProfile=gate.admin!.profile;
  const self={user_id:gate.admin!.user.id,username:currentProfile?.username||"owner",admin_tag:currentProfile?.admin_tag||"OWNER",display_name:currentProfile?.display_name||(gate.admin!.user.user_metadata?.full_name as string)||"Chủ server",avatar_url:currentProfile?.avatar_url||(gate.admin!.user.user_metadata?.avatar_url as string)||null};
  let ownerMember: {user_id:string;username:string;admin_tag:string;display_name:string;avatar_url:string|null} | null = gate.admin!.role==="owner" ? self : null;
  if(gate.admin!.role!=="owner"){
    const {data:authUsers}=await db.auth.admin.listUsers({page:1,perPage:1000});
    const ownerUser=authUsers?.users?.find(u=>u.app_metadata?.role==="admin");
    ownerMember=ownerUser?{user_id:ownerUser.id,username:"owner",admin_tag:"OWNER",display_name:(ownerUser.user_metadata?.full_name as string)||"Chủ server",avatar_url:(ownerUser.user_metadata?.avatar_url as string)||null}:null;
  }
  const members=[...(ownerMember?[ownerMember]:[]),...(ownerAccounts||[]),...(accounts||[]).filter(a=>a.user_id!==ownerMember?.user_id)];
  if(!members.some(m=>m.user_id===self.user_id))members.push(self);
  return NextResponse.json({messages:enriched,members,self,role:gate.admin!.role,permissions:gate.admin!.permissions});
}

export async function POST(request:NextRequest){
  const gate=await requireAdmin("chat.use");
  if(gate.response)return gate.response;
  const db=gate.admin!.db;
  const contentType=request.headers.get("content-type")||"";
  if(contentType.includes("multipart/form-data")){
    const form=await request.formData();
    const file=form.get("file");
    if(!(file instanceof File))return jsonError("Không tìm thấy ảnh.");
    if(file.size<1||file.size>5*1024*1024)return jsonError("Ảnh phải nhỏ hơn 5 MB.");
    const mime=file.type.toLowerCase();
    const ext=({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"} as Record<string,string>)[mime];
    if(!ext)return jsonError("Chỉ hỗ trợ JPG, PNG, WEBP hoặc GIF.");
    const path=gate.admin!.user.id+"/"+randomUUID()+"."+ext;
    const bytes=Buffer.from(await file.arrayBuffer());
    const {error}=await db.storage.from("admin-chat-media").upload(path,bytes,{contentType:mime,upsert:false});
    if(error)return jsonError(error.message,500);
    const signed=await db.storage.from("admin-chat-media").createSignedUrl(path,3600);
    return NextResponse.json({path,url:signed.data?.signedUrl||null},{status:201});
  }

  const body=await request.json().catch(()=>({}));
  const action=textValue(body.action,32);
  const user=gate.admin!.user;
  const profile=gate.admin!.profile;
  const sender_name=profile?.display_name||(user.user_metadata?.full_name as string)||"Chủ server";
  const sender_tag=profile?.admin_tag||"OWNER";

  if(action==="send"){
    const content=textValue(body.content,4000);
    const attachment_path=textValue(body.attachment_path,300);
    if(!content&&!attachment_path)return jsonError("Tin nhắn đang trống.");
    if(attachment_path&&!attachment_path.startsWith(user.id+"/"))return jsonError("Ảnh đính kèm không hợp lệ.");
    const {data,error}=await db.from("manager_chat_messages").insert({sender_user_id:user.id,sender_name,sender_tag,content,attachment_path:attachment_path||null}).select("*").single();
    if(error)return jsonError(error.message,500);
    return NextResponse.json({message:data},{status:201});
  }

  if(action==="poll"){
    const question=textValue(body.question,240);
    const labels=Array.isArray(body.options)?body.options.map((x:unknown)=>textValue(x,100)).filter(Boolean).slice(0,10):[];
    if(!question||labels.length<2)return jsonError("Bình chọn cần câu hỏi và ít nhất 2 lựa chọn.");
    const {data:message,error:messageError}=await db.from("manager_chat_messages").insert({sender_user_id:user.id,sender_name,sender_tag,content:"📊 Bình chọn: "+question}).select("*").single();
    if(messageError||!message)return jsonError(messageError?.message||"Không tạo được tin nhắn.",500);
    const {data:poll,error:pollError}=await db.from("manager_chat_polls").insert({message_id:message.id,question,created_by:user.id}).select("*").single();
    if(pollError||!poll){await db.from("manager_chat_messages").delete().eq("id",message.id);return jsonError(pollError?.message||"Không tạo được bình chọn.",500);}
    const {error:optionError}=await db.from("manager_chat_poll_options").insert(labels.map((label:string)=>({poll_id:poll.id,label})));
    if(optionError)return jsonError(optionError.message,500);
    return NextResponse.json({ok:true},{status:201});
  }

  if(action==="vote"){
    const poll_id=textValue(body.poll_id,80),option_id=textValue(body.option_id,80);
    const {data:option}=await db.from("manager_chat_poll_options").select("id").eq("id",option_id).eq("poll_id",poll_id).maybeSingle();
    if(!option)return jsonError("Lựa chọn bình chọn không hợp lệ.");
    const {error}=await db.from("manager_chat_poll_votes").upsert({poll_id,option_id,user_id:user.id},{onConflict:"poll_id,user_id"});
    if(error)return jsonError(error.message,500);
    return NextResponse.json({ok:true});
  }

  if(action==="pin"||action==="edit"||action==="revoke"){
    const id=textValue(body.id,80);
    const {data:message,error}=await db.from("manager_chat_messages").select("id,sender_user_id,attachment_path").eq("id",id).single();
    if(error||!message)return jsonError("Không tìm thấy tin nhắn.",404);
    const isOwner=gate.admin!.role==="owner";
    if(action==="pin"){
      if(!isOwner&&!gate.admin!.permissions.includes("chat.moderate"))return jsonError("Bạn không có quyền ghim tin nhắn.",403);
      const {error:updateError}=await db.from("manager_chat_messages").update({is_pinned:body.pinned===true}).eq("id",id);
      if(updateError)return jsonError(updateError.message,500);
    }else{
      if(message.sender_user_id!==user.id&&!isOwner)return jsonError("Chỉ người gửi hoặc Chủ server mới được sửa/thu hồi tin này.",403);
      if(action==="edit"){
        const content=textValue(body.content,4000);
        if(!content)return jsonError("Nội dung không được trống.");
        const {error:updateError}=await db.from("manager_chat_messages").update({content,edited_at:new Date().toISOString()}).eq("id",id).is("revoked_at",null);
        if(updateError)return jsonError(updateError.message,500);
      }else{
        const {error:updateError}=await db.from("manager_chat_messages").update({content:"",attachment_path:null,revoked_at:new Date().toISOString(),is_pinned:false}).eq("id",id);
        if(updateError)return jsonError(updateError.message,500);
        if(message.attachment_path)await db.storage.from("admin-chat-media").remove([message.attachment_path]);
      }
    }
    return NextResponse.json({ok:true});
  }

  if(action==="delete-poll"){
    const poll_id=textValue(body.poll_id,80);
    const {data:poll,error}=await db.from("manager_chat_polls").select("id,created_by,message_id").eq("id",poll_id).single();
    if(error||!poll)return jsonError("Không tìm thấy bình chọn.",404);
    if(poll.created_by!==user.id&&gate.admin!.role!=="owner")return jsonError("Chỉ người tạo hoặc Chủ server mới được xóa bình chọn.",403);
    const {error:deleteError}=await db.from("manager_chat_messages").delete().eq("id",poll.message_id);
    if(deleteError)return jsonError(deleteError.message,500);
    return NextResponse.json({ok:true});
  }
  return jsonError("Action không hợp lệ.");
}
