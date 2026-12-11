create or replace function public.purchase_shop_item_atomic(p_user_id uuid,p_item_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_balance integer; v_total integer; v_price integer; v_cat text; v_days integer;
  v_item_type text; v_exp timestamptz; v_vip boolean; v_badges jsonb:='[]'::jsonb;
begin
  if p_user_id is null or coalesce(trim(p_item_id),'')='' then return jsonb_build_object('ok',false,'reason','invalid_item'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  select xp_balance,xp_total into v_balance,v_total from public.profiles where id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','profile_missing'); end if;
  select xp_price,category,premium_days into v_price,v_cat,v_days from public.shop_items where id=p_item_id;
  if not found then return jsonb_build_object('ok',false,'reason','item_not_found'); end if;
  if coalesce(v_price,0)<0 then return jsonb_build_object('ok',false,'reason','invalid_price'); end if;
  if v_cat='premium' then
    if coalesce(v_days,0)<=0 then return jsonb_build_object('ok',false,'reason','invalid_vip_item'); end if;
    if coalesce(v_balance,0)<v_price then return jsonb_build_object('ok',false,'reason','insufficient_xp','xp_balance',v_balance); end if;
    select greatest(now(),coalesce(vip_expires_at,'-infinity'::timestamptz)) + make_interval(days=>v_days)
      into v_exp from public.profiles where id=p_user_id;
    update public.profiles set xp_balance=xp_balance-v_price,is_vip=true,vip_expires_at=v_exp,
      subscription_expires_at=v_exp,updated_at=now() where id=p_user_id;
    insert into public.user_inventory(user_id,item_id,item_type,expires_at) values(p_user_id,p_item_id,'vip',v_exp);
  else
    v_item_type:=case v_cat when 'banner' then 'theme' when 'frame' then 'badge' when 'icon' then 'badge'
      when 'theme' then 'theme' when 'badge' then 'badge' else null end;
    if v_item_type is null then return jsonb_build_object('ok',false,'reason','unsupported_category'); end if;
    if exists(select 1 from public.user_inventory where user_id=p_user_id and item_id=p_item_id and (expires_at is null or expires_at>now()))
       or exists(select 1 from public.user_shop_inventory where user_id=p_user_id and item_id=p_item_id) then
      return jsonb_build_object('ok',false,'reason','already_owned');
    end if;
    if coalesce(v_balance,0)<v_price then return jsonb_build_object('ok',false,'reason','insufficient_xp','xp_balance',v_balance); end if;
    update public.profiles set xp_balance=xp_balance-v_price,updated_at=now() where id=p_user_id;
    insert into public.user_inventory(user_id,item_id,item_type) values(p_user_id,p_item_id,v_item_type);
    insert into public.user_shop_inventory(user_id,item_id,xp_paid) values(p_user_id,p_item_id,v_price) on conflict(user_id,item_id) do nothing;
  end if;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(p_user_id,'shop_purchase:'||gen_random_uuid()::text,'shop_purchase',0,'miniapp','shop_purchase',null,-v_price,jsonb_build_object('item_id',p_item_id,'category',v_cat));
  v_badges:=public._batmusic_refresh_badges(p_user_id);
  select xp_total,xp_balance,is_vip,vip_expires_at into v_total,v_balance,v_vip,v_exp from public.profiles where id=p_user_id;
  return jsonb_build_object('ok',true,'xp_balance',v_balance,'xp_total',v_total,'owned_item',p_item_id,'is_vip',v_vip,'vip_expires_at',v_exp,'newly_unlocked_badges',v_badges);
end;
$$;

create or replace function public.award_xp_event(
  p_user_id uuid,p_source text,p_action_type text,p_amount integer,
  p_dedup_key text,p_daily_cap_count integer,p_meta jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_expected integer; v_cap integer; v_count integer; v_total integer; v_balance integer;
  v_inserted integer; v_badges jsonb:='[]'::jsonb; v_day timestamptz;
begin
  if p_user_id is null or p_source is null or p_source not in ('bot','miniapp','maui_app') or coalesce(length(trim(p_dedup_key)),0)=0 then
    return jsonb_build_object('ok',false,'reason','invalid');
  end if;
  case p_action_type
    when 'onboarding' then v_expected:=50; v_cap:=0;
    when 'cloud_track_saved' then v_expected:=10; v_cap:=5;
    when 'play_track' then v_expected:=2; v_cap:=5;
    when 'ask_ai' then v_expected:=5; v_cap:=3;
    when 'get_lyrics' then v_expected:=5; v_cap:=2;
    when 'referral_inviter' then v_expected:=50; v_cap:=0;
    when 'referral_invitee' then v_expected:=25; v_cap:=0;
    else return jsonb_build_object('ok',false,'reason','unsupported_action');
  end case;
  if p_amount is distinct from v_expected or (v_cap>0 and p_daily_cap_count is distinct from v_cap) then
    return jsonb_build_object('ok',false,'reason','invalid_reward');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  perform 1 from public.profiles where id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','profile_missing'); end if;
  if exists(select 1 from public.xp_events where user_id=p_user_id and dedup_key=p_dedup_key) then
    select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
    return jsonb_build_object('ok',true,'duplicate',true,'xp_awarded',0,'xp_total',v_total,'xp_balance',v_balance);
  end if;
  v_day:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
  if v_cap>0 then
    select count(*) into v_count from public.xp_events where user_id=p_user_id and action_type=p_action_type and created_at>=v_day;
    if v_count>=v_cap then
      select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
      return jsonb_build_object('ok',true,'cap_reached',true,'xp_awarded',0,'xp_total',v_total,'xp_balance',v_balance);
    end if;
  end if;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(p_user_id,p_dedup_key,p_action_type,p_amount,p_source,p_action_type,p_dedup_key,p_amount,coalesce(p_meta,'{}'::jsonb))
  on conflict do nothing;
  get diagnostics v_inserted=row_count;
  if v_inserted=0 then
    select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
    return jsonb_build_object('ok',true,'duplicate',true,'xp_awarded',0,'xp_total',v_total,'xp_balance',v_balance);
  end if;
  update public.profiles set xp_total=coalesce(xp_total,0)+p_amount,xp_balance=coalesce(xp_balance,0)+p_amount,
    level=floor((coalesce(xp_total,0)+p_amount)::numeric/500)::integer+1,updated_at=now()
  where id=p_user_id returning xp_total,xp_balance into v_total,v_balance;
  insert into public.user_daily_quests(user_id,quest_date,ai_or_lyrics_done,track_done)
  values(p_user_id,(now() at time zone 'UTC')::date,p_action_type in ('ask_ai','get_lyrics'),p_action_type in ('play_track','cloud_track_saved'))
  on conflict(user_id,quest_date) do update set
    ai_or_lyrics_done=public.user_daily_quests.ai_or_lyrics_done or excluded.ai_or_lyrics_done,
    track_done=public.user_daily_quests.track_done or excluded.track_done;
  v_badges:=public._batmusic_refresh_badges(p_user_id);
  select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
  return jsonb_build_object('ok',true,'duplicate',false,'xp_awarded',p_amount,'xp_total',v_total,'xp_balance',v_balance,'newly_unlocked_badges',v_badges);
end;
$$;
