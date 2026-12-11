import {NextRequest,NextResponse} from "next/server";
import {requireAdmin} from "@/lib/admin";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest){
 const gate=await requireAdmin("chat.use");
 if(gate.response)return gate.response;
 const after=request.nextUrl.searchParams.get("after");
 let query=gate.admin!.db.from("manager_chat_messages").select("id,sender_user_id,sender_name,sender_tag,content,attachment_path,created_at");
 if(after&&Number.isFinite(Date.parse(after)))query=query.gt("created_at",after).neq("sender_user_id",gate.admin!.user.id).order("created_at",{ascending:true}).limit(20);
 else query=query.order("created_at",{ascending:false}).limit(1);
 const {data,error}=await query;
 if(error)return NextResponse.json({error:error.message},{status:500});
 const rows=after?(data||[]):(data||[]).reverse();
 const cursor=rows.length?rows[rows.length-1].created_at:after;
 return NextResponse.json({messages:rows.map(m=>({...m,content:m.content|| (m.attachment_path?"Đã gửi một hình ảnh":"")})),cursor});
}
