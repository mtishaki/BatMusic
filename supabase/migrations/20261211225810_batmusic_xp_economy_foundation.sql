-- BatMusic XP economy foundation. Additive and rerunnable.
alter table public.profiles
  add column if not exists xp_balance integer,
  add column if not exists equipped_theme text,
  add column if not exists equipped_badge text,
  add column if not exists referred_by uuid;

update public.profiles set xp_balance = greatest(coalesce(xp_total,0),0) where xp_balance is null;
alter table public.profiles alter column xp_balance set default 0;
alter table public.profiles alter column xp_balance set not null;
update public.profiles set equipped_theme = 'violet' where equipped_theme is null;
alter table public.profiles alter column equipped_theme set default 'violet';
alter table public.profiles alter column equipped_theme set not null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='profiles_referred_by_fkey' and conrelid='public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_referred_by_fkey
      foreign key (referred_by) references public.profiles(id) on delete set null;
  end if;
end $$;

-- Extend the existing xp_events ledger without dropping legacy columns or constraints.
alter table public.xp_events
  add column if not exists source text,
  add column if not exists action_type text,
  add column if not exists dedup_key text,
  add column if not exists balance_delta integer,
  add column if not exists meta jsonb;

update public.xp_events
set source = coalesce(source,'bot'),
    action_type = coalesce(action_type,event_type,'legacy'),
    dedup_key = coalesce(dedup_key,event_id),
    balance_delta = coalesce(balance_delta,xp_delta,0),
    meta = coalesce(meta,'{}'::jsonb)
where source is null or action_type is null or balance_delta is null or meta is null;

alter table public.xp_events alter column source set default 'bot';
alter table public.xp_events alter column source set not null;
alter table public.xp_events alter column action_type set default 'legacy';
alter table public.xp_events alter column action_type set not null;
alter table public.xp_events alter column balance_delta set default 0;
alter table public.xp_events alter column balance_delta set not null;
alter table public.xp_events alter column meta set default '{}'::jsonb;
alter table public.xp_events alter column meta set not null;

create unique index if not exists xp_events_user_dedup_key_uidx
  on public.xp_events(user_id,dedup_key) where dedup_key is not null;
create index if not exists xp_events_user_created_at_idx
  on public.xp_events(user_id,created_at desc);

create table if not exists public.user_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null references public.shop_items(id) on delete restrict,
  item_type text not null,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz
);
create unique index if not exists user_inventory_permanent_unique_idx
  on public.user_inventory(user_id,item_id)
  where expires_at is null and item_type in ('theme','badge');
create index if not exists user_inventory_user_idx on public.user_inventory(user_id);

create table if not exists public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_key text not null,
  unlocked_at timestamptz not null default now(),
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  primary key(user_id,badge_key)
);

create table if not exists public.user_favorite_tracks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  track_id uuid not null references public.telegram_user_tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,track_id)
);

create table if not exists public.user_daily_quests (
  user_id uuid not null references public.profiles(id) on delete cascade,
  quest_date date not null default (timezone('utc',now()))::date,
  gift_done boolean not null default false,
  ai_or_lyrics_done boolean not null default false,
  track_done boolean not null default false,
  combo_claimed boolean not null default false,
  primary key(user_id,quest_date)
);

create table if not exists public.telegram_referrals (
  telegram_user_id bigint primary key,
  inviter_profile_id uuid not null references public.profiles(id) on delete cascade,
  invitee_profile_id uuid unique references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  inviter_awarded boolean not null default false,
  invitee_awarded boolean not null default false
);

alter table public.user_inventory enable row level security;
alter table public.user_badges enable row level security;
alter table public.user_favorite_tracks enable row level security;
alter table public.user_daily_quests enable row level security;
alter table public.telegram_referrals enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_inventory' and policyname='user_inventory_select_own') then
    create policy user_inventory_select_own on public.user_inventory for select to authenticated using ((select auth.uid())=user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_badges' and policyname='user_badges_select_own') then
    create policy user_badges_select_own on public.user_badges for select to authenticated using ((select auth.uid())=user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_favorite_tracks' and policyname='user_favorite_tracks_select_own') then
    create policy user_favorite_tracks_select_own on public.user_favorite_tracks for select to authenticated using ((select auth.uid())=user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_daily_quests' and policyname='user_daily_quests_select_own') then
    create policy user_daily_quests_select_own on public.user_daily_quests for select to authenticated using ((select auth.uid())=user_id);
  end if;
end $$;

grant select on public.user_inventory,public.user_badges,public.user_favorite_tracks,public.user_daily_quests to authenticated;
grant all on public.user_inventory,public.user_badges,public.user_favorite_tracks,public.user_daily_quests,public.telegram_referrals to service_role;
