-- Dedicated Supabase project. Run once as postgres. All access via verified Netlify Functions.
create table public.travel_trips (
 id uuid primary key, uid uuid not null references auth.users on delete cascade,
 data jsonb not null, updated timestamptz not null default now()
);
create index on public.travel_trips(uid,updated desc);
create table public.travel_calls (
 id uuid primary key, uid uuid not null references auth.users on delete cascade,
 guest boolean not null, created timestamptz not null default now(), action text not null,
 reserved integer not null, tokens_in int, tokens_out int, status text not null default 'started'
);
create index on public.travel_calls(created);
create table public.travel_settings (singleton boolean primary key default true check(singleton),
 paused boolean not null default true, max_calls int not null default 20 check(max_calls between 1 and 20),
 max_neurons int not null default 3000 check(max_neurons between 138 and 3000));
insert into public.travel_settings default values;
alter table public.travel_trips enable row level security;
alter table public.travel_calls enable row level security;
alter table public.travel_settings enable row level security;
revoke all on public.travel_trips,public.travel_calls,public.travel_settings from public,anon,authenticated;
grant select,insert,update,delete on public.travel_trips,public.travel_calls,public.travel_settings to service_role;
-- No client policies. Reject direct REST access even for authenticated users.
create function public.travel_admit(who uuid, is_guest boolean, job uuid, kind text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare t timestamptz := date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
s travel_settings; n int := case when kind='ai' then 138 else 0 end;
begin
 select * into s from travel_settings where singleton for update;
 if not found then return false; end if;
 delete from travel_calls where created < now()-interval '30 days';
 if kind='ai' then
 if s.paused or exists(select 1 from travel_calls where action='ai' and (status='started' and created>now()-interval '65 seconds' or created>=t and status='exhausted'))
 or (select count(*)>=s.max_calls or coalesce(sum(reserved),0)+n>s.max_neurons
 or (is_guest and (count(*) filter(where guest)>=10 or count(*) filter(where uid=who)>=3 or coalesce(sum(reserved) filter(where guest),0)+n>1500))
 from travel_calls where action='ai' and created>=t)
 or (select count(*)>=3 or (is_guest and count(*) filter(where uid=who)>0) from travel_calls where action='ai' and created>now()-interval '60 seconds') then return false; end if;
 else
 if (select count(*)>=60 or count(*) filter(where uid=who)>=30 from travel_calls where action!='ai' and created>now()-interval '60 seconds')
 or (select count(*)>=300 from travel_calls where action!='ai' and created>=t) then return false; end if;
 end if;
 insert into travel_calls(id,uid,guest,action,reserved) values(job,who,is_guest,kind,n) on conflict do nothing;
 return found;
end $$;
revoke execute on function public.travel_admit(uuid,boolean,uuid,text) from public,anon,authenticated;
grant execute on function public.travel_admit(uuid,boolean,uuid,text) to service_role;
