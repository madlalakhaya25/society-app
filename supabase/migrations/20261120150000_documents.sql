-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
--
-- Society data store.
-- Every record (society, member, payment, request, ...) is one JSON document keyed by its path,
-- e.g. societies/busizwe-phuthuma/members/BP-0001. Browsers never touch this table: row level
-- security is on with no policies, and only the server (the api Edge Function, using the service
-- role) can call the functions below.

create table public.docs (
  path       text primary key check (path ~ '^[A-Za-z0-9_.@+-]+(/[A-Za-z0-9 _.@+-]+)*$'),
  parent     text not null,                 -- collection path, e.g. societies/x/members
  coll       text not null,                 -- last part of parent, e.g. members (for group queries)
  id         text not null,
  data       jsonb not null,
  version    bigint not null default 1,
  updated_at timestamptz not null default now()
);
create index docs_parent_idx on public.docs (parent);
create index docs_coll_idx on public.docs (coll);
create index docs_data_idx on public.docs using gin (data jsonb_path_ops);

alter table public.docs enable row level security;
revoke all on table public.docs from anon, authenticated, public;

-- Deep merge (used for set(..., { merge: true })): maps merge, everything else is replaced.
create or replace function public.jsonb_deep_merge(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' and not (b ? '$date') then (
      select coalesce(jsonb_object_agg(k, case
        when a ? k and b ? k then public.jsonb_deep_merge(a -> k, b -> k)
        when b ? k then b -> k else a -> k end), '{}'::jsonb)
      from (select jsonb_object_keys(a) union select jsonb_object_keys(b)) as keys(k))
    else b end
$$;

-- Read documents by path. Missing paths come back with version 0 and null data.
create or replace function public.doc_get(paths text[])
returns table (path text, data jsonb, version bigint)
language sql stable security definer set search_path = public as $$
  select p, d.data, coalesce(d.version, 0)
  from unnest(paths) with ordinality as u(p, i)
  left join public.docs d on d.path = u.p
  order by u.i
$$;

-- Query one collection (or every collection with this name when grp is true).
-- filters: [{ "f": "status", "op": "==", "v": "active" }, ...]; ops: == != < <= > >= in
create or replace function public.doc_query(parent_path text, filters jsonb default '[]', order_field text default null,
  order_desc boolean default false, max_rows int default 1000, grp boolean default false, count_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sql text; f jsonb; fpath text[]; v jsonb; op text; lhs text; rhs text; result jsonb;
begin
  sql := 'from public.docs where ' || case when grp then format('coll = %L', parent_path) else format('parent = %L', parent_path) end;
  for f in select * from jsonb_array_elements(coalesce(filters, '[]')) loop
    fpath := string_to_array(f->>'f', '.');
    op := f->>'op'; v := f->'v';
    if op not in ('==', '!=', '<', '<=', '>', '>=', 'in') then raise exception 'bad operator %', op; end if;
    if op = '==' then
      sql := sql || format(' and data #> %L = %L::jsonb', fpath, v);
    elsif op = '!=' then
      sql := sql || format(' and data #> %L is distinct from %L::jsonb', fpath, v);
    elsif op = 'in' then
      sql := sql || format(' and data #> %L = any (select jsonb_array_elements(%L::jsonb))', fpath, v);
    else
      if jsonb_typeof(v) = 'number' then
        lhs := format('(data #>> %L)::numeric', fpath); rhs := format('%L::numeric', v #>> '{}');
      elsif jsonb_typeof(v) = 'object' and v ? '$date' then
        lhs := format('(data #>> %L) collate "C"', fpath || '{$date}'::text[]); rhs := format('%L collate "C"', v->>'$date');
      else
        lhs := format('(data #>> %L) collate "C"', fpath); rhs := format('%L collate "C"', v #>> '{}');
      end if;
      sql := sql || format(' and %s %s %s', lhs, op, rhs);
    end if;
  end loop;
  if count_only then
    execute 'select to_jsonb(count(*)) ' || sql into result;
    return result;
  end if;
  if order_field is not null then
    fpath := string_to_array(order_field, '.');
    sql := sql || format(' order by case when jsonb_typeof(data #> %1$L) = ''number'' then (data #>> %1$L)::numeric end %2$s nulls last,'
      || ' coalesce(data #>> %3$L, data #>> %1$L) collate "C" %2$s nulls last', fpath, case when order_desc then 'desc' else 'asc' end,
      fpath || '{$date}'::text[]);
  else
    sql := sql || ' order by path';
  end if;
  sql := sql || format(' limit %s', greatest(1, least(coalesce(max_rows, 1000), 5000)));
  execute 'select coalesce(jsonb_agg(jsonb_build_object(''path'', path, ''data'', data, ''version'', version)), ''[]''::jsonb) from (select path, data, version '
    || sql || ') q' into result;
  return result;
end $$;

-- Apply writes atomically. reads: [{ "path", "version" }] read inside a transaction (version 0 = did not exist);
-- if any changed since, nothing is written and { ok: false } comes back so the caller retries.
-- writes: [{ "op": set|merge|update|create|delete, "path", "data", "union": { field: [values] } }]
create or replace function public.doc_commit(reads jsonb default '[]', writes jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; w jsonb; cur bigint; p text; parts text[]; par text; d jsonb; k text; vals jsonb;
begin
  -- Lock every path involved, in a fixed order, so concurrent commits cannot interleave.
  perform pg_advisory_xact_lock(hashtextextended(x, 0))
  from (select distinct x from (
    select e->>'path' as x from jsonb_array_elements(coalesce(reads, '[]')) e
    union all select e->>'path' from jsonb_array_elements(coalesce(writes, '[]')) e) s order by x) t;

  for r in select * from jsonb_array_elements(coalesce(reads, '[]')) loop
    select version into cur from public.docs where path = r->>'path';
    if coalesce(cur, 0) <> (r->>'version')::bigint then
      return jsonb_build_object('ok', false, 'conflict', r->>'path');
    end if;
  end loop;

  for w in select * from jsonb_array_elements(coalesce(writes, '[]')) loop
    p := w->>'path';
    parts := string_to_array(p, '/');
    if array_length(parts, 1) is null or array_length(parts, 1) % 2 <> 0 then raise exception 'bad document path %', p; end if;
    par := array_to_string(parts[1:array_length(parts, 1) - 1], '/');
    d := coalesce(w->'data', '{}'::jsonb);
    case w->>'op'
      when 'delete' then
        delete from public.docs where path = p;
      when 'create' then
        if exists (select 1 from public.docs where path = p) then
          return jsonb_build_object('ok', false, 'exists', p);
        end if;
        insert into public.docs (path, parent, coll, id, data) values (p, par, parts[array_length(parts, 1) - 1], parts[array_length(parts, 1)], d);
      when 'set' then
        insert into public.docs (path, parent, coll, id, data) values (p, par, parts[array_length(parts, 1) - 1], parts[array_length(parts, 1)], d)
        on conflict (path) do update set data = excluded.data, version = docs.version + 1, updated_at = now();
      when 'merge' then
        insert into public.docs (path, parent, coll, id, data) values (p, par, parts[array_length(parts, 1) - 1], parts[array_length(parts, 1)], d)
        on conflict (path) do update set data = public.jsonb_deep_merge(docs.data, excluded.data), version = docs.version + 1, updated_at = now();
      when 'update' then
        if not exists (select 1 from public.docs where path = p) then
          return jsonb_build_object('ok', false, 'missing', p);
        end if;
        update public.docs set data = data || d, version = version + 1, updated_at = now() where path = p;
        for k, vals in select * from jsonb_each(coalesce(w->'union', '{}'::jsonb)) loop
          update public.docs set data = jsonb_set(data, array[k], (
            select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from (
              select jsonb_array_elements(case when jsonb_typeof(data->k) = 'array' then data->k else '[]'::jsonb end) x
              union select jsonb_array_elements(vals)) s)) where path = p;
        end loop;
      else
        raise exception 'bad write op %', w->>'op';
    end case;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- Server secrets (code pepper, member session key) are created inside the database's encrypted vault,
-- so no person ever sees or copies them, and a copy of the tables alone does not contain them.
create or replace function public.server_secret(secret_name text)
returns text language plpgsql security definer set search_path = public, vault as $$
declare s text;
begin
  if secret_name not in ('code_pepper', 'member_session_key') then raise exception 'unknown secret'; end if;
  select decrypted_secret into s from vault.decrypted_secrets where name = secret_name;
  if s is null then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), secret_name);
    select decrypted_secret into s from vault.decrypted_secrets where name = secret_name;
  end if;
  return s;
end $$;

revoke all on function public.doc_get(text[]) from public, anon, authenticated;
revoke all on function public.doc_query(text, jsonb, text, boolean, int, boolean, boolean) from public, anon, authenticated;
revoke all on function public.doc_commit(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.server_secret(text) from public, anon, authenticated;
revoke all on function public.jsonb_deep_merge(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.doc_get(text[]) to service_role;
grant execute on function public.doc_query(text, jsonb, text, boolean, int, boolean, boolean) to service_role;
grant execute on function public.doc_commit(jsonb, jsonb) to service_role;
grant execute on function public.server_secret(text) to service_role;
grant execute on function public.jsonb_deep_merge(jsonb, jsonb) to service_role;

-- Uploaded documents (proof of payment, death certificates). Private: opened only through
-- short-lived links that the server creates for admins.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 8388608,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;
