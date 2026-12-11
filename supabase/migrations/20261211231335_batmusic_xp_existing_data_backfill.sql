update public.profiles
set level=floor(greatest(coalesce(xp_total,0),0)::numeric/500)::integer+1,
    xp_balance=coalesce(xp_balance,greatest(coalesce(xp_total,0),0)),
    equipped_theme=coalesce(equipped_theme,'violet');

insert into public.user_inventory(user_id,item_id,item_type,acquired_at)
select i.user_id,i.item_id,
       case s.category when 'banner' then 'theme' when 'frame' then 'badge' when 'icon' then 'badge' else null end,
       coalesce(i.purchased_at,now())
from public.user_shop_inventory i
join public.shop_items s on s.id=i.item_id
where s.category in ('banner','frame','icon')
  and not exists(select 1 from public.user_inventory ui where ui.user_id=i.user_id and ui.item_id=i.item_id)
on conflict do nothing;

insert into public.user_daily_quests(user_id,quest_date,gift_done)
select user_id,claim_date,true
from public.telegram_daily_claims
where claim_date=(now() at time zone 'UTC')::date
on conflict(user_id,quest_date) do update set gift_done=true;

select public._batmusic_refresh_badges(id) from public.profiles;
