create or replace function public.purchase_vip_with_xp(p_plan_code text,p_days integer,p_xp_cost integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_uid uuid:=auth.uid(); v_balance integer; v_vip boolean; v_vip_exp timestamptz;
  v_sub_exp timestamptz; v_days integer; v_cost integer; v_plan text; v_base timestamptz; v_exp timestamptz;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode='28000'; end if;
  case lower(coalesce(p_plan_code,''))
    when 'vip_white_7d' then v_days:=7;v_cost:=2000;v_plan:='vip_white_7d';
    when 'vip_green_14d' then v_days:=14;v_cost:=7000;v_plan:='vip_green_14d';
    when 'vip_blue_30d' then v_days:=30;v_cost:=20000;v_plan:='vip_blue_30d';
    else raise exception 'Invalid VIP plan code' using errcode='22023';
  end case;
  if p_days is distinct from v_days or p_xp_cost is distinct from v_cost then
    raise exception 'Plan duration or price mismatch' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_uid::text));
  select xp_balance,is_vip,vip_expires_at,subscription_expires_at
    into v_balance,v_vip,v_vip_exp,v_sub_exp from public.profiles where id=v_uid for update;
  if not found then raise exception 'Profile not found'; end if;
  if coalesce(v_balance,0)<v_cost then
    raise exception 'Insufficient XP balance: required %, available %',v_cost,coalesce(v_balance,0) using errcode='22023';
  end if;
  v_base:=greatest(now(),coalesce(v_vip_exp,'-infinity'::timestamptz),coalesce(v_sub_exp,'-infinity'::timestamptz));
  v_exp:=v_base+make_interval(days=>v_days);
  update public.profiles set xp_balance=xp_balance-v_cost,is_vip=true,vip_plan=v_plan,vip_expires_at=v_exp,
    subscription_type=v_plan,subscription_expires_at=v_exp,updated_at=now() where id=v_uid;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(v_uid,'vip-purchase:'||gen_random_uuid()::text,'vip_purchase',0,'maui_app','shop_purchase',null,-v_cost,jsonb_build_object('plan_code',v_plan,'days',v_days));
  return jsonb_build_object('success',true,'plan_code',v_plan,'days_added',v_days,
    'xp_remaining',(select xp_balance from public.profiles where id=v_uid),'xp_balance',(select xp_balance from public.profiles where id=v_uid),
    'xp_total',(select xp_total from public.profiles where id=v_uid),'vip_expires_at',v_exp,'admin_comped',false);
end;
$$;

create or replace function public.secure_add_xp(p_user_id uuid,p_amount integer,p_source text,p_reference_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_uid uuid:=auth.uid();v_rows integer;v_total integer;v_balance integer;v_source text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode='28000'; end if;
  if p_user_id is distinct from v_uid then raise exception 'User ID mismatch' using errcode='42501'; end if;
  if p_amount is null or p_amount<=0 or p_amount>50 then raise exception 'XP amount must be between 1 and 50' using errcode='22023'; end if;
  if p_reference_id is null or length(trim(p_reference_id))=0 or length(p_reference_id)>128 then raise exception 'A valid reference_id is required' using errcode='22023'; end if;
  v_source:=case when p_source in ('bot','miniapp','maui_app') then p_source else 'maui_app' end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_uid::text));
  perform 1 from public.profiles where id=v_uid for update;
  if not found then raise exception 'Profile not found'; end if;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(v_uid,p_reference_id,p_source,p_amount,v_source,'maui_listening','secure_xp:'||p_reference_id,p_amount,jsonb_build_object('legacy_source',p_source))
  on conflict do nothing;
  get diagnostics v_rows=row_count;
  if v_rows=0 then
    select xp_total,xp_balance into v_total,v_balance from public.profiles where id=v_uid;
    return jsonb_build_object('success',true,'duplicate',true,'xp_total',v_total,'xp_balance',v_balance);
  end if;
  update public.profiles set xp_total=coalesce(xp_total,0)+p_amount,xp_balance=coalesce(xp_balance,0)+p_amount,
    xp_monthly=coalesce(xp_monthly,0)+p_amount,monthly_xp=coalesce(monthly_xp,0)+p_amount,
    level=floor((coalesce(xp_total,0)+p_amount)::numeric/500)::integer+1,updated_at=now()
  where id=v_uid returning xp_total,xp_balance into v_total,v_balance;
  return jsonb_build_object('success',true,'duplicate',false,'xp_added',p_amount,'xp_total',v_total,'xp_balance',v_balance);
end;
$$;

create or replace function public.secure_add_xp(xp_amount integer)
returns void language plpgsql security definer set search_path=''
as $$
declare v_uid uuid:=auth.uid();v_event text:=gen_random_uuid()::text;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  if xp_amount<=0 or xp_amount>50 then raise exception 'Invalid XP amount'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_uid::text));
  update public.profiles set xp_total=coalesce(xp_total,0)+xp_amount,xp_balance=coalesce(xp_balance,0)+xp_amount,
    monthly_xp=coalesce(monthly_xp,0)+xp_amount,
    level=floor((coalesce(xp_total,0)+xp_amount)::numeric/500)::integer+1,updated_at=now()
  where id=v_uid;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(v_uid,v_event,'legacy_secure_add_xp',xp_amount,'maui_app','legacy_secure_add_xp',null,xp_amount,'{}'::jsonb);
end;
$$;

create or replace function public.add_user_xp(xp_amount integer,xp_reason text,ev_type text,ev_id text)
returns integer language plpgsql security definer set search_path=''
as $$
declare v_uid uuid:=auth.uid();v_total integer;v_rows integer;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if xp_amount<=0 or xp_amount>100 then return 0; end if;
  insert into public.xp_events(user_id,event_id,event_type,xp_delta,source,action_type,dedup_key,balance_delta,meta)
  values(v_uid,ev_id,ev_type,xp_amount,'maui_app',coalesce(ev_type,'legacy'),ev_id,xp_amount,jsonb_build_object('reason',xp_reason))
  on conflict do nothing;
  get diagnostics v_rows=row_count;
  if v_rows=0 then select xp_total into v_total from public.profiles where id=v_uid;return coalesce(v_total,0);end if;
  update public.profiles set xp_total=coalesce(xp_total,0)+xp_amount,xp_balance=coalesce(xp_balance,0)+xp_amount,
    level=floor((coalesce(xp_total,0)+xp_amount)::numeric/500)::integer+1,updated_at=now()
  where id=v_uid returning xp_total into v_total;
  return coalesce(v_total,0);
end;
$$;
