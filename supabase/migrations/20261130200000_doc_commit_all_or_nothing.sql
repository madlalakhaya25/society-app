-- doc_commit: all writes of one commit are saved together, or none of them.
-- Before, a "create" that found the document already there (or an "update" that found it missing) stopped the loop
-- and returned, but the writes before it in the same commit stayed saved. The money ledger relies on "create"
-- failing cleanly (the same payment can never be counted twice), so those two cases now undo the whole commit.
-- The answers to the server are unchanged: { ok: true }, { ok: false, conflict }, { ok: false, exists }, { ok: false, missing }.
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

  -- The writes run in their own block: an error inside it undoes every write made in it.
  begin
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
            raise exception using errcode = 'U0E01', message = p;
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
            raise exception using errcode = 'U0M01', message = p;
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
  exception
    when sqlstate 'U0E01' then return jsonb_build_object('ok', false, 'exists', sqlerrm);
    when sqlstate 'U0M01' then return jsonb_build_object('ok', false, 'missing', sqlerrm);
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Same rights as before: only the server (service role) may call it.
revoke all on function public.doc_commit(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.doc_commit(jsonb, jsonb) to service_role;
