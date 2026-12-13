-- Period leaderboard aggregates derived from the existing XP event ledger.
-- Additive and rerunnable: no XP-awarding logic or historical migration is modified.
create index if not exists xp_events_created_at_user_id_period_idx
  on public.xp_events (created_at, user_id);

create or replace view public.xp_leaderboard_periods
with (security_invoker = true)
as
  select user_id, 'week'::text as period, sum(coalesce(xp_delta, 0))::bigint as xp_total
  from public.xp_events
  where created_at >= (date_trunc('week', now() at time zone 'UTC') at time zone 'UTC')
  group by user_id
  having sum(coalesce(xp_delta, 0)) > 0
  union all
  select user_id, 'month'::text as period, sum(coalesce(xp_delta, 0))::bigint as xp_total
  from public.xp_events
  where created_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
  group by user_id
  having sum(coalesce(xp_delta, 0)) > 0;

revoke all on public.xp_leaderboard_periods from anon, authenticated;
grant select on public.xp_leaderboard_periods to service_role;
