create or replace function public.complete_telegram_referral(p_telegram_user_id bigint,p_invitee_profile_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_inviter uuid; v_month_start timestamptz; v_count integer;
  v_inviter_result jsonb; v_invitee_result jsonb;
begin
  if p_invitee_profile_id is null or p_telegram_user_id is null then
    return jsonb_build_object('ok',false,'reason','invalid');
  end if;
  select inviter_profile_id into v_inviter
  from public.telegram_referrals
  where telegram_user_id=p_telegram_user_id and invitee_profile_id is null
  for update;
  if v_inviter is null or v_inviter=p_invitee_profile_id then
    return jsonb_build_object('ok',false,'reason','no_valid_referral');
  end if;
  if exists(select 1 from public.telegram_accounts where user_id=p_invitee_profile_id and telegram_user_id<>p_telegram_user_id) then
    return jsonb_build_object('ok',false,'reason','invitee_already_linked');
  end if;
  if exists(select 1 from public.profiles where id=p_invitee_profile_id and referred_by is not null) then
    return jsonb_build_object('ok',false,'reason','already_referred');
  end if;

  -- Serialize referrals per inviter so concurrent signups cannot exceed 20/month.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_inviter::text));
  v_month_start:=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
  select count(*) into v_count from public.xp_events
  where user_id=v_inviter and action_type='referral_inviter' and created_at>=v_month_start;

  update public.telegram_referrals
  set invitee_profile_id=p_invitee_profile_id,completed_at=now()
  where telegram_user_id=p_telegram_user_id and invitee_profile_id is null;
  if not found then return jsonb_build_object('ok',false,'reason','already_completed'); end if;

  update public.profiles set referred_by=v_inviter where id=p_invitee_profile_id and referred_by is null;
  if not found then return jsonb_build_object('ok',false,'reason','already_referred'); end if;

  v_invitee_result:=public.award_xp_event(
    p_invitee_profile_id,'bot','referral_invitee',25,
    'referral_invitee:'||p_invitee_profile_id::text,0,jsonb_build_object('inviter_id',v_inviter)
  );
  if v_count<20 then
    v_inviter_result:=public.award_xp_event(
      v_inviter,'bot','referral_inviter',50,
      'referral_inviter:'||p_invitee_profile_id::text,0,jsonb_build_object('invitee_id',p_invitee_profile_id)
    );
    update public.telegram_referrals set inviter_awarded=true where telegram_user_id=p_telegram_user_id;
  end if;
  update public.telegram_referrals set invitee_awarded=true where telegram_user_id=p_telegram_user_id;
  return jsonb_build_object('ok',true,'inviter_awarded',v_count<20,'invitee_awarded',true,
    'inviter_result',v_inviter_result,'invitee_result',v_invitee_result);
end;
$$;
