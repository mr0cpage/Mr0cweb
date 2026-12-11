create or replace function public.track_mroc_referral(p_code text,p_referred_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v public.mroc_referral_codes%rowtype;
begin
 select * into v from public.mroc_referral_codes where code=upper(trim(p_code)) and is_active=true
 and (expires_at is null or expires_at>now()) and (max_uses is null or used_count<max_uses) for update;
 if not found then return jsonb_build_object('ok',false,'error','Mã giới thiệu không hợp lệ hoặc đã hết hạn.'); end if;
 if exists(select 1 from public.mroc_referral_events where referral_code_id=v.id and referred_hash=p_referred_hash) then
  return jsonb_build_object('ok',false,'error','Thiết bị này đã ghi nhận mã giới thiệu.'); end if;
 insert into public.mroc_referral_events(referral_code_id,referred_hash) values(v.id,p_referred_hash);
 update public.mroc_referral_codes set used_count=used_count+1 where id=v.id;
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.track_mroc_referral(text,text) from public,anon,authenticated;
grant execute on function public.track_mroc_referral(text,text) to service_role;
