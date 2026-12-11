do $$ begin
  if not exists(select 1 from pg_constraint where conname='xp_events_source_check' and conrelid='public.xp_events'::regclass) then
    alter table public.xp_events add constraint xp_events_source_check check (source in ('bot','miniapp','maui_app')) not valid;
    alter table public.xp_events validate constraint xp_events_source_check;
  end if;
end $$;

create or replace function public.prevent_xp_event_mutation()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  raise exception 'xp_events is an immutable ledger' using errcode='55000';
end;
$$;

drop trigger if exists xp_events_immutable on public.xp_events;
create trigger xp_events_immutable
before update or delete on public.xp_events
for each row execute function public.prevent_xp_event_mutation();

revoke all on function public.prevent_xp_event_mutation() from public,anon,authenticated;
