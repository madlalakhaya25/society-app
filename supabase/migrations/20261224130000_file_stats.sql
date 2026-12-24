-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
-- 2.66.0, slip storage: what the private "files" bucket holds, for the storage panel (super admins) and the slip archive's size
-- check (the owner's backup script compares each Google Drive copy with the size the app holds before the app's copy is deleted).
-- Counts and sizes only, never a file. Server only.

-- The society's files (count and bytes) and every stored file of the project (the free plan's 1 GB counts them all).
create or replace function public.file_stats(sid text)
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select jsonb_build_object(
    'count', count(*) filter (where o.bucket_id = 'files' and o.name like 'societies/' || sid || '/%'),
    'bytes', coalesce(sum((o.metadata->>'size')::bigint) filter (where o.bucket_id = 'files' and o.name like 'societies/' || sid || '/%'), 0),
    'projectBytes', coalesce(sum((o.metadata->>'size')::bigint), 0))
  from storage.objects o
$$;
revoke all on function public.file_stats(text) from public, anon, authenticated;
grant execute on function public.file_stats(text) to service_role;

-- The size in bytes of each named file of the society (name -> size); a file that is not there is left out.
create or replace function public.file_sizes(sid text, names text[])
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select coalesce(jsonb_object_agg(o.name, (o.metadata->>'size')::bigint), '{}'::jsonb)
  from storage.objects o
  where o.bucket_id = 'files' and o.name = any (names) and o.name like 'societies/' || sid || '/%'
$$;
revoke all on function public.file_sizes(text, text[]) from public, anon, authenticated;
grant execute on function public.file_sizes(text, text[]) to service_role;
