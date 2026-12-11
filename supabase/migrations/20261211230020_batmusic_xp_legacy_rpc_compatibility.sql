alter table public.user_settings add column if not exists language text;
update public.user_settings set language='fa' where language is null or language not in ('fa','en');
alter table public.user_settings alter column language set default 'fa';

create or replace function public.award_play_track_xp(p_user_id uuid,p_track_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_recent timestamptz; v_result jsonb; v_day date:=(now() at time zone 'UTC')::date;
begin
  if p_user_id is null or p_track_id is null then return jsonb_build_object('ok',false,'reason','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  select max(created_at) into v_recent from public.xp_events
    where user_id=p_user_id and action_type='play_track';
  if v_recent is not null and v_recent>now()-interval '30 seconds' then
    return jsonb_build_object('ok',true,'xp_awarded',0,'cooldown',true,'cooldown_until',v_recent+interval '30 seconds');
  end if;
  v_result:=public.award_xp_event(p_user_id,'miniapp','play_track',2,'play_track:'||p_track_id::text||':'||v_day::text,5,jsonb_build_object('track_id',p_track_id));
  return v_result;
end;
$$;

create or replace function public.toggle_favorite_track(p_user_id uuid,p_track_id uuid,p_telegram_user_id bigint)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_exists boolean;
begin
  if p_user_id is null or p_track_id is null or not exists(
    select 1 from public.telegram_accounts where user_id=p_user_id and telegram_user_id=p_telegram_user_id
  ) then return jsonb_build_object('ok',false,'reason','not_linked'); end if;
  if not exists(select 1 from public.telegram_user_tracks where id=p_track_id and telegram_user_id=p_telegram_user_id) then
    return jsonb_build_object('ok',false,'reason','track_not_found');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  select exists(select 1 from public.user_favorite_tracks where user_id=p_user_id and track_id=p_track_id) into v_exists;
  if v_exists then
    delete from public.user_favorite_tracks where user_id=p_user_id and track_id=p_track_id;
    return jsonb_build_object('ok',true,'is_favorite',false);
  else
    insert into public.user_favorite_tracks(user_id,track_id) values(p_user_id,p_track_id) on conflict do nothing;
    return jsonb_build_object('ok',true,'is_favorite',true);
  end if;
end;
$$;

create or replace function public.telegram_claim_daily_gift(p_telegram_user_id bigint,p_xp integer default 25)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user_id uuid;
begin
  select user_id into v_user_id from public.telegram_accounts where telegram_user_id=p_telegram_user_id;
  if v_user_id is null then return jsonb_build_object('ok',false,'reason','not_linked'); end if;
  return public.claim_daily_gift_v2(v_user_id);
end;
$$;

create or replace function public.telegram_purchase_shop_item(p_user_id uuid,p_item_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.telegram_accounts where user_id=p_user_id) then
    return jsonb_build_object('ok',false,'reason','not_linked');
  end if;
  return public.purchase_shop_item_atomic(p_user_id,p_item_id);
end;
$$;

create or replace function public.purchase_shop_item(p_user_id uuid,p_item_id text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_result jsonb; v_uid uuid:=auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_user_id is distinct from v_uid then raise exception 'User ID mismatch' using errcode='42501'; end if;
  v_result:=public.purchase_shop_item_atomic(v_uid,p_item_id);
  return coalesce((v_result->>'ok')::boolean,false);
end;
$$;

revoke all on function public.award_play_track_xp(uuid,uuid) from public,anon,authenticated;
grant execute on function public.award_play_track_xp(uuid,uuid) to service_role;
revoke all on function public.toggle_favorite_track(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.toggle_favorite_track(uuid,uuid,bigint) to service_role;
revoke all on function public.telegram_claim_daily_gift(bigint,integer) from public,anon,authenticated;
grant execute on function public.telegram_claim_daily_gift(bigint,integer) to service_role;
revoke all on function public.telegram_purchase_shop_item(uuid,text) from public,anon,authenticated;
grant execute on function public.telegram_purchase_shop_item(uuid,text) to service_role;
