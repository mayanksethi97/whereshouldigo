-- Run after schema.sql. Use random 32-byte secret(s) outside Git.
create schema if not exists travel_private;
revoke all on schema travel_private from public,anon,authenticated;
create table travel_private.guard(id boolean primary key default true check(id), key_hash text not null,owner_hash text not null);
alter table travel_private.guard enable row level security;
create function public.travel_gate(admin_only boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
 select 1 from travel_private.guard
 where encode(sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-travel-key','utf8')),'hex')
 = case when admin_only then owner_hash else key_hash end
 or (not admin_only and encode(sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-travel-key','utf8')),'hex')=owner_hash)
 )
$$;
revoke execute on function public.travel_gate(boolean) from public,anon;
grant execute on function public.travel_gate(boolean) to authenticated;
grant select,insert,update,delete on public.travel_trips to authenticated;
create policy own_trip on public.travel_trips for all to authenticated
 using (uid=(select auth.uid()) and (select public.travel_gate(false)))
 with check (uid=(select auth.uid()) and (select public.travel_gate(false)));
grant select,update on public.travel_settings to authenticated;
create policy read_limits on public.travel_settings for select to authenticated using ((select public.travel_gate(false)));
create policy edit_limits on public.travel_settings for update to authenticated using ((select public.travel_gate(true))) with check ((select public.travel_gate(true)));
grant update(status,tokens_in,tokens_out),select on public.travel_calls to authenticated;
create policy read_logs on public.travel_calls for select to authenticated using ((select public.travel_gate(true)) or ((select public.travel_gate(false)) and uid=(select auth.uid())));
create policy finish_job on public.travel_calls for update to authenticated using (uid=(select auth.uid()) and (select public.travel_gate(false))) with check (uid=(select auth.uid()) and (select public.travel_gate(false)));
create function public.travel_reserve(job uuid,kind text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if public.travel_gate(false) is not true or kind not in ('ai','plan','cities','hotels') then return false; end if;
 return public.travel_admit(auth.uid(),not public.travel_gate(true),job,kind);
end $$;
create function public.travel_total() returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from public.travel_calls where public.travel_gate(false) and action='ai' and created>= date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'
$$;
revoke execute on function public.travel_reserve(uuid,text),public.travel_total() from public,anon;
grant execute on function public.travel_reserve(uuid,text),public.travel_total() to authenticated;
