import {NextRequest,NextResponse} from "next/server";
import {requireAdmin} from "@/lib/admin";
export const dynamic="force-dynamic";
export async function PATCH(request:NextRequest){
 const gate=await requireAdmin("chat.use");
 if(gate.response)return gate.response;
 const body=await request.json().catch(()=>({}));
 const name=typeof body.display_name==="string"?body.display_name.trim().slice(0,60):"";
 const avatar=typeof body.avatar_url==="string"?body.avatar_url.trim().slice(0,500):"";
 if(!name)return NextResponse.json({error:"Tên hiển thị không được trống."},{status:400});
 if(avatar&&!/^https:\/\//i.test(avatar))return NextResponse.json({error:"Avatar phải là URL HTTPS."},{status:400});
 if(gate.admin!.role==="owner"){
  const {error}=await gate.admin!.db.auth.admin.updateUserById(gate.admin!.user.id,{user_metadata:{...gate.admin!.user.user_metadata,full_name:name,avatar_url:avatar||null}});
  if(error)return NextResponse.json({error:error.message},{status:400});
  return NextResponse.json({ok:true});
 }
 if(gate.admin!.role==="manager_owner"){
  const {error}=await gate.admin!.db.from("manager_owner_accounts").update({display_name:name,avatar_url:avatar||null,updated_at:new Date().toISOString()}).eq("user_id",gate.admin!.user.id);
  if(error)return NextResponse.json({error:error.message},{status:400});
  await gate.admin!.db.auth.admin.updateUserById(gate.admin!.user.id,{user_metadata:{...gate.admin!.user.user_metadata,full_name:name,avatar_url:avatar||null}});
  return NextResponse.json({ok:true});
 }
 const tag=typeof body.admin_tag==="string"?body.admin_tag.trim():(gate.admin!.profile as {admin_tag:string}).admin_tag;
 if(!/^[A-Za-z0-9_-]{2,24}$/.test(tag)||["OWNER","EVERYONE"].includes(tag.toUpperCase()))return NextResponse.json({error:"ID tài khoản không hợp lệ hoặc đã được dành riêng."},{status:400});
 const {error}=await gate.admin!.db.from("manager_subaccounts").update({display_name:name,admin_tag:tag,avatar_url:avatar||null,updated_at:new Date().toISOString()}).eq("user_id",gate.admin!.user.id);
 if(error)return NextResponse.json({error:error.message},{status:400});
 await gate.admin!.db.auth.admin.updateUserById(gate.admin!.user.id,{user_metadata:{display_name:name}});
 return NextResponse.json({ok:true});
}
