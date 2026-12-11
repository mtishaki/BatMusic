create or replace function public._batmusic_grant_badge(p_user_id uuid,p_badge_key text,p_reward integer)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_rows integer;
begin
  insert into public.user_badges(user_id,badge_key,xp_awarded)
  values(p_user_id,p_badge_key,greatest(p_reward,0))
  on conflict(user_id,badge_key) do nothing;
  get diagnostics v_rows=row_count;
  if v_rows=0 then return false; end if;
  if p_reward>0 then
    update public.profiles
      set xp_total=coalesce(xp_total,0)+p_reward,
          xp_balance=coalesce(xp_balance,0)+p_reward,
          level=floor((coalesce(xp_total,0)+p_reward)::numeric/500)::integer+1,
          updated_at=now()
    where id=p_user_id;
    insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
    values(p_user_id,'badge:'||p_badge_key,'badge_unlock',p_reward,'bot','badge_unlock','badge:'||p_badge_key,p_reward,jsonb_build_object('badge_key',p_badge_key))
    on conflict do nothing;
  end if;
  return true;
end;
$$;

create or replace function public._batmusic_refresh_badges(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_total integer; v_vip boolean; v_streak integer; v_tracks integer; v_new jsonb:='[]'::jsonb;
begin
  select coalesce(xp_total,0), (is_vip and (vip_expires_at is null or vip_expires_at>now()) or vip_expires_at>now())
  into v_total,v_vip from public.profiles where id=p_user_id;
  if exists(select 1 from public.telegram_accounts where user_id=p_user_id)
     and public._batmusic_grant_badge(p_user_id,'early_bat',20) then v_new:=v_new||jsonb_build_array('early_bat'); end if;
  select coalesce(max(streak_days),0) into v_streak from public.telegram_daily_claims where user_id=p_user_id;
  if v_streak>=3 and public._batmusic_grant_badge(p_user_id,'streak_3',30) then v_new:=v_new||jsonb_build_array('streak_3'); end if;
  if v_streak>=7 and public._batmusic_grant_badge(p_user_id,'streak_7',75) then v_new:=v_new||jsonb_build_array('streak_7'); end if;
  select count(*) into v_tracks
  from public.telegram_user_tracks t
  join public.telegram_accounts a on a.telegram_user_id=t.telegram_user_id
  where a.user_id=p_user_id;
  if v_tracks>=3 and public._batmusic_grant_badge(p_user_id,'cloud_keeper',40) then v_new:=v_new||jsonb_build_array('cloud_keeper'); end if;
  if v_total>=1000 and public._batmusic_grant_badge(p_user_id,'club_1k',100) then v_new:=v_new||jsonb_build_array('club_1k'); end if;
  if coalesce(v_vip,false) and public._batmusic_grant_badge(p_user_id,'vip_legend',150) then v_new:=v_new||jsonb_build_array('vip_legend'); end if;
  return v_new;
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
  if p_user_id is null or p_source not in ('bot','miniapp','maui_app') or coalesce(length(trim(p_dedup_key)),0)=0 then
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
    select count(*) into v_count from public.xp_events
    where user_id=p_user_id and action_type=p_action_type and created_at>=v_day;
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
  update public.profiles set
    xp_total=coalesce(xp_total,0)+p_amount,
    xp_balance=coalesce(xp_balance,0)+p_amount,
    level=floor((coalesce(xp_total,0)+p_amount)::numeric/500)::integer+1,
    updated_at=now()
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

create or replace function public.claim_daily_gift_v2(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_tid bigint; v_today date:=(now() at time zone 'UTC')::date; v_prev date;
  v_streak integer:=1; v_bonus integer:=0; v_award integer:=25; v_total integer; v_balance integer;
  v_badges jsonb:='[]'::jsonb;
begin
  if p_user_id is null then return jsonb_build_object('ok',false,'reason','invalid_user'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  select telegram_user_id into v_tid from public.telegram_accounts where user_id=p_user_id;
  if v_tid is null then return jsonb_build_object('ok',false,'reason','not_linked'); end if;
  perform 1 from public.profiles where id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','profile_missing'); end if;
  select claim_date into v_prev from public.telegram_daily_claims where telegram_user_id=v_tid order by claim_date desc limit 1;
  if v_prev=v_today then
    select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
    return jsonb_build_object('ok',false,'reason','already_claimed','streak_days',(select streak_days from public.telegram_daily_claims where telegram_user_id=v_tid and claim_date=v_today),'xp_total',v_total,'xp_balance',v_balance,'next_gift_at',((v_today+1)::timestamp at time zone 'UTC'));
  elsif v_prev=v_today-1 then
    select streak_days+1 into v_streak from public.telegram_daily_claims where telegram_user_id=v_tid and claim_date=v_prev;
  end if;
  v_bonus:=case v_streak when 3 then 15 when 7 then 50 when 30 then 200 else 0 end;
  v_award:=25+v_bonus;
  insert into public.telegram_daily_claims(telegram_user_id,user_id,claim_date,streak_days,xp_awarded)
  values(v_tid,p_user_id,v_today,v_streak,v_award);
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(p_user_id,'daily_gift:'||v_today::text,'daily_gift',v_award,'bot','daily_gift','daily_gift:'||v_today::text,v_award,jsonb_build_object('streak_days',v_streak,'streak_bonus',v_bonus));
  update public.profiles set xp_total=coalesce(xp_total,0)+v_award,xp_balance=coalesce(xp_balance,0)+v_award,
    level=floor((coalesce(xp_total,0)+v_award)::numeric/500)::integer+1,updated_at=now()
  where id=p_user_id returning xp_total,xp_balance into v_total,v_balance;
  insert into public.user_daily_quests(user_id,quest_date,gift_done)
  values(p_user_id,v_today,true)
  on conflict(user_id,quest_date) do update set gift_done=true;
  v_badges:=public._batmusic_refresh_badges(p_user_id);
  select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
  return jsonb_build_object('ok',true,'xp_awarded',v_award,'streak_bonus',v_bonus,'streak_days',v_streak,'xp_total',v_total,'xp_balance',v_balance,'level',(select level from public.profiles where id=p_user_id),'next_gift_at',((v_today+1)::timestamp at time zone 'UTC'),'newly_unlocked_badges',v_badges);
end;
$$;

create or replace function public.claim_daily_combo_quest(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_day date:=(now() at time zone 'UTC')::date; v_total integer; v_balance integer; v_badges jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  perform 1 from public.profiles where id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','profile_missing'); end if;
  insert into public.user_daily_quests(user_id,quest_date) values(p_user_id,v_day) on conflict do nothing;
  if not exists(select 1 from public.user_daily_quests where user_id=p_user_id and quest_date=v_day and gift_done and ai_or_lyrics_done and track_done and not combo_claimed) then
    return jsonb_build_object('ok',false,'reason','quest_incomplete');
  end if;
  update public.user_daily_quests set combo_claimed=true where user_id=p_user_id and quest_date=v_day and not combo_claimed;
  if not found then return jsonb_build_object('ok',false,'reason','already_claimed'); end if;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(p_user_id,'daily_combo:'||v_day::text,'daily_combo',30,'miniapp','daily_combo','daily_combo:'||v_day::text,30,'{}'::jsonb);
  update public.profiles set xp_total=coalesce(xp_total,0)+30,xp_balance=coalesce(xp_balance,0)+30,
    level=floor((coalesce(xp_total,0)+30)::numeric/500)::integer+1,updated_at=now()
  where id=p_user_id returning xp_total,xp_balance into v_total,v_balance;
  v_badges:=public._batmusic_refresh_badges(p_user_id);
  select xp_total,xp_balance into v_total,v_balance from public.profiles where id=p_user_id;
  return jsonb_build_object('ok',true,'xp_awarded',30,'xp_total',v_total,'xp_balance',v_balance,'level',(select level from public.profiles where id=p_user_id),'newly_unlocked_badges',v_badges);
end;
$$;

create or replace function public.purchase_shop_item_atomic(p_user_id uuid,p_item_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_balance integer; v_price integer; v_cat text; v_days integer; v_item_type text; v_exp timestamptz; v_vip boolean; v_total integer;
begin
  if p_user_id is null or coalesce(trim(p_item_id),'')='' then return jsonb_build_object('ok',false,'reason','invalid_item'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  select xp_balance,xp_total into v_balance,v_total from public.profiles where id=p_user_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','profile_missing'); end if;
  select xp_price,category,premium_days into v_price,v_cat,v_days from public.shop_items where id=p_item_id;
  if not found then return jsonb_build_object('ok',false,'reason','item_not_found'); end if;
  if v_cat='premium' then
    if coalesce(v_days,0)<=0 then return jsonb_build_object('ok',false,'reason','invalid_vip_item'); end if;
    if coalesce(v_balance,0)<v_price then return jsonb_build_object('ok',false,'reason','insufficient_xp','xp_balance',v_balance); end if;
    select greatest(now(),coalesce(vip_expires_at,'-infinity'::timestamptz)) + make_interval(days=>v_days)
      into v_exp from public.profiles where id=p_user_id;
    update public.profiles set xp_balance=xp_balance-v_price,is_vip=true,vip_expires_at=v_exp,
      subscription_expires_at=v_exp,updated_at=now() where id=p_user_id;
    insert into public.user_inventory(user_id,item_id,item_type,expires_at) values(p_user_id,p_item_id,'vip',v_exp);
  else
    v_item_type:=case v_cat when 'theme' then 'theme' when 'badge' then 'badge' when 'frame' then 'frame' when 'banner' then 'banner' when 'icon' then 'icon' else null end;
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
  select xp_total,xp_balance,is_vip,vip_expires_at into v_total,v_balance,v_vip,v_exp from public.profiles where id=p_user_id;
  return jsonb_build_object('ok',true,'xp_balance',v_balance,'xp_total',v_total,'owned_item',p_item_id,'is_vip',v_vip,'vip_expires_at',v_exp);
end;
$$;

create or replace function public.equip_user_item(p_user_id uuid,p_item_type text,p_item_value text)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
  if p_user_id is null or p_item_type not in ('theme','badge') or coalesce(trim(p_item_value),'')='' then
    return jsonb_build_object('ok',false,'reason','invalid_item');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  if p_item_type='theme' and p_item_value<>'violet'
     and not exists(select 1 from public.user_inventory where user_id=p_user_id and item_type='theme' and item_id=p_item_value and (expires_at is null or expires_at>now())) then
    return jsonb_build_object('ok',false,'reason','not_owned');
  end if;
  if p_item_type='badge'
     and not exists(select 1 from public.user_inventory where user_id=p_user_id and item_type='badge' and item_id=p_item_value and (expires_at is null or expires_at>now())) then
    return jsonb_build_object('ok',false,'reason','not_owned');
  end if;
  if p_item_type='theme' then update public.profiles set equipped_theme=p_item_value,updated_at=now() where id=p_user_id;
  else update public.profiles set equipped_badge=p_item_value,updated_at=now() where id=p_user_id; end if;
  return jsonb_build_object('ok',true,'equipped_theme',(select equipped_theme from public.profiles where id=p_user_id),'equipped_badge',(select equipped_badge from public.profiles where id=p_user_id));
end;
$$;

create or replace function public.award_maui_listening_xp(p_track_key text,p_listened_seconds integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_uid uuid:=auth.uid(); v_day date:=(now() at time zone 'UTC')::date; v_key text; v_count integer; v_total integer; v_balance integer;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if coalesce(length(trim(p_track_key)),0)=0 or length(p_track_key)>200 or coalesce(p_listened_seconds,0)<60 then
    return jsonb_build_object('ok',false,'reason','invalid_listening_event');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_uid::text));
  perform 1 from public.profiles where id=v_uid for update;
  if not found then return jsonb_build_object('ok',false,'reason','profile_missing'); end if;
  v_key:='maui_listen:'||p_track_key||':'||v_day::text;
  if exists(select 1 from public.xp_events where user_id=v_uid and dedup_key=v_key) then
    select xp_total,xp_balance into v_total,v_balance from public.profiles where id=v_uid;
    return jsonb_build_object('ok',true,'duplicate',true,'xp_awarded',0,'xp_total',v_total,'xp_balance',v_balance);
  end if;
  select count(*) into v_count from public.xp_events where user_id=v_uid and action_type='maui_listening' and created_at >= (v_day::timestamp at time zone 'UTC');
  if v_count>=12 then
    select xp_total,xp_balance into v_total,v_balance from public.profiles where id=v_uid;
    return jsonb_build_object('ok',true,'cap_reached',true,'xp_awarded',0,'xp_total',v_total,'xp_balance',v_balance);
  end if;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(v_uid,v_key,'maui_listening',5,'maui_app','maui_listening',v_key,5,jsonb_build_object('track_key',p_track_key,'listened_seconds',p_listened_seconds));
  update public.profiles set xp_total=coalesce(xp_total,0)+5,xp_balance=coalesce(xp_balance,0)+5,
    level=floor((coalesce(xp_total,0)+5)::numeric/500)::integer+1,updated_at=now()
  where id=v_uid returning xp_total,xp_balance into v_total,v_balance;
  return jsonb_build_object('ok',true,'xp_awarded',5,'xp_total',v_total,'xp_balance',v_balance);
end;
$$;

create or replace function public.complete_telegram_referral(p_telegram_user_id bigint,p_invitee_profile_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_inviter uuid; v_month_start timestamptz; v_count integer; v_inviter_result jsonb; v_invitee_result jsonb;
begin
  select inviter_profile_id into v_inviter from public.telegram_referrals where telegram_user_id=p_telegram_user_id and invitee_profile_id is null for update;
  if v_inviter is null or v_inviter=p_invitee_profile_id then return jsonb_build_object('ok',false,'reason','no_valid_referral'); end if;
  if exists(select 1 from public.telegram_accounts where user_id=p_invitee_profile_id and telegram_user_id<>p_telegram_user_id) then
    return jsonb_build_object('ok',false,'reason','invitee_already_linked');
  end if;
  v_month_start:=date_trunc('month',now());
  select count(*) into v_count from public.xp_events where user_id=v_inviter and action_type='referral_inviter' and created_at>=v_month_start;
  update public.telegram_referrals set invitee_profile_id=p_invitee_profile_id,completed_at=now() where telegram_user_id=p_telegram_user_id and invitee_profile_id is null;
  update public.profiles set referred_by=v_inviter where id=p_invitee_profile_id and referred_by is null;
  v_invitee_result:=public.award_xp_event(p_invitee_profile_id,'bot','referral_invitee',25,'referral_invitee:'||p_invitee_profile_id::text,0,jsonb_build_object('inviter_id',v_inviter));
  if v_count<20 then
    v_inviter_result:=public.award_xp_event(v_inviter,'bot','referral_inviter',50,'referral_inviter:'||p_invitee_profile_id::text,0,jsonb_build_object('invitee_id',p_invitee_profile_id));
    update public.telegram_referrals set inviter_awarded=true where telegram_user_id=p_telegram_user_id;
  end if;
  update public.telegram_referrals set invitee_awarded=true where telegram_user_id=p_telegram_user_id;
  return jsonb_build_object('ok',true,'inviter_awarded',v_count<20,'invitee_awarded',true,'inviter_result',v_inviter_result,'invitee_result',v_invitee_result);
end;
$$;

revoke all on function public._batmusic_grant_badge(uuid,text,integer) from public,anon,authenticated;
revoke all on function public._batmusic_refresh_badges(uuid) from public,anon,authenticated;
revoke all on function public.award_xp_event(uuid,text,text,integer,text,integer,jsonb) from public,anon,authenticated;
revoke all on function public.claim_daily_gift_v2(uuid) from public,anon,authenticated;
revoke all on function public.claim_daily_combo_quest(uuid) from public,anon,authenticated;
revoke all on function public.purchase_shop_item_atomic(uuid,text) from public,anon,authenticated;
revoke all on function public.equip_user_item(uuid,text,text) from public,anon,authenticated;
revoke all on function public.complete_telegram_referral(bigint,uuid) from public,anon,authenticated;
grant execute on function public._batmusic_grant_badge(uuid,text,integer) to service_role;
grant execute on function public._batmusic_refresh_badges(uuid) to service_role;
grant execute on function public.award_xp_event(uuid,text,text,integer,text,integer,jsonb) to service_role;
grant execute on function public.claim_daily_gift_v2(uuid) to service_role;
grant execute on function public.claim_daily_combo_quest(uuid) to service_role;
grant execute on function public.purchase_shop_item_atomic(uuid,text) to service_role;
grant execute on function public.equip_user_item(uuid,text,text) to service_role;
grant execute on function public.complete_telegram_referral(bigint,uuid) to service_role;

revoke all on function public.award_maui_listening_xp(text,integer) from public,anon;
grant execute on function public.award_maui_listening_xp(text,integer) to authenticated;
