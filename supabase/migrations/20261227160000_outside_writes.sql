-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
--
-- 2.103.0: a list of the changes to records that were not made by the app, so the nightly check can say so (nightcheck.js, "No record
-- changed outside the app"). Every write of the app (pages, the scheduled jobs, Claude) goes through the api and doc_commit, and carries
-- the server's role in the request. A change typed straight into the database (the SQL editor, a data migration, a restore) does not.
--
-- It is an alarm, not a lock: it never stops, changes or fails a write. Any error inside it is swallowed with a warning in the
-- database's log. A write of the app costs one look at a setting and saves nothing.
-- Kept: the path, what was done, when, and the database role. Never what a record holds. An email address in a path (an admin's record)
-- is left out: it says "(email)".
-- To undo: drop trigger docs_outside_write on public.docs;

create table public.outside_writes (
  id   bigserial primary key,
  at   timestamptz not null default now(),
  op   text not null,          -- INSERT, UPDATE or DELETE
  path text not null,          -- which record, e.g. societies/x/members/BP-0001
  who  text not null           -- the database role, e.g. postgres
);
-- Nobody reads or changes it directly: only the trigger adds to it and only outside_writes_since reads it.
alter table public.outside_writes enable row level security;
revoke all on table public.outside_writes from public, anon, authenticated, service_role;
revoke all on sequence public.outside_writes_id_seq from public, anon, authenticated, service_role;

create or replace function public.docs_outside_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  claims text;
begin
  -- The setting is missing or empty for a change typed into the database, and could be anything: read as JSON only when it is JSON.
  claims := current_setting('request.jwt.claims', true);
  if pg_input_is_valid(claims, 'jsonb') then
    if claims::jsonb ->> 'role' = 'service_role' then return null; end if; -- the app
  end if;
  insert into public.outside_writes (op, path, who)
  values (tg_op, regexp_replace(case when tg_op = 'DELETE' then old.path else new.path end, '[^/]*@[^/]*', '(email)', 'g'), session_user);
  return null;
exception when others then
  raise warning 'docs_outside_write: % (the write itself went through)', sqlstate;
  return null;
end $$;
revoke all on function public.docs_outside_write() from public, anon, authenticated, service_role;

create trigger docs_outside_write
  after insert or update or delete on public.docs
  for each row execute function public.docs_outside_write();

-- For the nightly check: how many changes since then in one society's records (or in none's), the last 50 (newest first), and whether the
-- trigger is there and switched on, so a list that is empty because nothing is watching never reads as "all fine".
create or replace function public.outside_writes_since(since timestamptz, sid text)
returns jsonb language sql stable security definer set search_path = public as $$
  with w as (
    select o.id, o.at, o.op, o.path from public.outside_writes o
    where o.at >= since
      and (o.path = 'societies/' || sid or starts_with(o.path, 'societies/' || sid || '/') or not starts_with(o.path, 'societies/'))
  )
  select jsonb_build_object(
    'on', exists (select 1 from pg_catalog.pg_trigger t
      where t.tgrelid = 'public.docs'::regclass and t.tgname = 'docs_outside_write' and t.tgenabled in ('O', 'A')),
    'count', (select count(*) from w),
    'list', coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'op', x.op, 'path', x.path) order by x.id desc)
      from (select * from w order by id desc limit 50) x), '[]'::jsonb))
$$;
-- Only the server (the api function, with the service key) may call it, as the other document functions.
revoke all on function public.outside_writes_since(timestamptz, text) from public, anon, authenticated;
grant execute on function public.outside_writes_since(timestamptz, text) to service_role;
