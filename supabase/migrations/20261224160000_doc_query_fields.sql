-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
-- 2.68.0: doc_query can return only some fields of each document, and can go on after a path, so the server reads a big collection
-- page by page instead of failing at 5,000 rows.
--
-- Why: every slip a member sends read all the payments waiting for a check or confirmed, whole (1.05 MB for about 917 payments on
-- 24 Dec 2026), only to compare the slip pictures' 16-letter fingerprints. Payments grow by about 500 a month, and one read stops at
-- 5,000 rows (the server then fails loudly, store.js), so from about August 2027 every slip would have failed.
--
--   fields      top-level field names: each document comes back with only those of them it has (a field it does not have is left out,
--               as before; a field kept as null stays null). null (the default): the whole document, as before.
--   after_path  only documents whose path comes after this one (the database returns them in path order, so the next page starts
--               where the last one ended). Only with no order_field. null (the default): from the start, as before.
--
-- The old call (7 arguments) still works and returns exactly what it did: both new arguments default to null. The server and the
-- database are released separately and either may come first: a server that is newer than the database sees "function not found"
-- for the new arguments and reads the old way (store.js), and an older server only ever sends the old arguments.
--
-- Dropped and made again (not "create or replace"), because a second doc_query with more arguments next to the old one would make
-- every old call ambiguous. Both happen inside the migration's one transaction, so no call ever finds it missing.

drop function if exists public.doc_query(text, jsonb, text, boolean, int, boolean, boolean);

create function public.doc_query(parent_path text, filters jsonb default '[]', order_field text default null,
  order_desc boolean default false, max_rows int default 1000, grp boolean default false, count_only boolean default false,
  fields text[] default null, after_path text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sql text; f jsonb; fpath text[]; v jsonb; op text; lhs text; rhs text; result jsonb; doc text;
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
  if after_path is not null then
    if order_field is not null then raise exception 'after_path reads in path order only'; end if;
    sql := sql || format(' and path > %L', after_path);
  end if;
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
  -- The fields asked for that the document has, with their values as stored ($1 is the list); every field when none were asked for.
  doc := case when fields is null then 'data'
    else 'coalesce((select jsonb_object_agg(k, data -> k) from unnest($1) k where data ? k), ''{}''::jsonb)' end;
  execute 'select coalesce(jsonb_agg(jsonb_build_object(''path'', path, ''data'', ' || doc || ', ''version'', version)), ''[]''::jsonb) from (select path, data, version '
    || sql || ') q' into result using fields;
  return result;
end $$;

revoke all on function public.doc_query(text, jsonb, text, boolean, int, boolean, boolean, text[], text) from public, anon, authenticated;
grant execute on function public.doc_query(text, jsonb, text, boolean, int, boolean, boolean, text[], text) to service_role;
