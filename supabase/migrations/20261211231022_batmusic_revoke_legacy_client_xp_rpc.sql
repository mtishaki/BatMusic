revoke all on function public.secure_add_xp(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.secure_add_xp(uuid,integer,text,text) to service_role;
revoke all on function public.secure_add_xp(integer) from public,anon,authenticated;
grant execute on function public.secure_add_xp(integer) to service_role;
revoke all on function public.trg_enforce_vip_expiration() from public,anon,authenticated;
