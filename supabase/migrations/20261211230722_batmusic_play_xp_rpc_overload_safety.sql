drop function if exists public.award_play_track_xp(uuid,uuid,text);
create function public.award_play_track_xp(p_user_id uuid,p_track_id uuid,p_source text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_recent timestamptz; v_result jsonb; v_day date:=(now() at time zone 'UTC')::date;
begin
  if p_user_id is null or p_track_id is null or p_source not in ('bot','miniapp') then
    return jsonb_build_object('ok',false,'reason','invalid');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text));
  select max(created_at) into v_recent from public.xp_events where user_id=p_user_id and action_type='play_track';
  if v_recent is not null and v_recent>now()-interval '30 seconds' then
    return jsonb_build_object('ok',true,'xp_awarded',0,'cooldown',true,'cooldown_until',v_recent+interval '30 seconds');
  end if;
  v_result:=public.award_xp_event(p_user_id,p_source,'play_track',2,'play_track:'||p_track_id::text||':'||v_day::text,5,jsonb_build_object('track_id',p_track_id));
  return v_result;
end;
$$;
create or replace function public.award_play_track_xp(p_user_id uuid,p_track_id uuid)
returns jsonb language sql security definer set search_path=''
as $$ select public.award_play_track_xp(p_user_id,p_track_id,'miniapp'); $$;
revoke all on function public.award_play_track_xp(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.award_play_track_xp(uuid,uuid) from public,anon,authenticated;
grant execute on function public.award_play_track_xp(uuid,uuid,text) to service_role;
grant execute on function public.award_play_track_xp(uuid,uuid) to service_role;
