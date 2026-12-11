insert into public.user_settings(user_id)
select p.id from public.profiles p
on conflict(user_id) do nothing;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  email_local text;
  profile_username text;
  profile_display_name text;
  profile_avatar text;
begin
  email_local:=split_part(coalesce(new.email,''),'@',1);
  email_local:=regexp_replace(lower(email_local),'[^a-z0-9_]','','g');
  if email_local='' then email_local:='batuser'; end if;

  profile_username:=left(email_local,40);
  if exists(select 1 from public.profiles p where p.username=profile_username and p.id<>new.id) then
    profile_username:=left(email_local,40)||'_'||substr(replace(new.id::text,'-',''),1,10);
  end if;

  profile_display_name:=coalesce(
    nullif(new.raw_user_meta_data->>'full_name',''),
    nullif(new.raw_user_meta_data->>'name',''),
    nullif(email_local,''),
    'BatMusic User'
  );
  profile_avatar:=coalesce(
    nullif(new.raw_user_meta_data->>'avatar_url',''),
    nullif(new.raw_user_meta_data->>'picture','')
  );

  insert into public.profiles(id,username,display_name,avatar_url,email,xp_total,level)
  values(new.id,profile_username,profile_display_name,profile_avatar,new.email,0,1)
  on conflict(id) do update set email=excluded.email;

  insert into public.user_settings(user_id)
  values(new.id)
  on conflict(user_id) do nothing;

  return new;
end;
$function$;
