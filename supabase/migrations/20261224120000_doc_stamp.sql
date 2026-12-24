-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
--
-- 2.65.0: a short summary of a set of documents, so the hold check (every 15 minutes) can see that nothing it reads has changed
-- without reading it all (adminmembers.js holdStamp and holdSkip). It returns how many documents there are under the given
-- collections and at the given paths, the sum of their versions and the latest change. Every write adds 1 to a version (doc_commit),
-- so any save, new record or deletion gives a different answer. Only counts and times come back, never what a document holds.
-- Measured on the real data (24 Dec 2026): about 1,350 documents, 8.5 ms, using the parent and path indexes.

create or replace function public.doc_stamp(parents text[] default '{}', paths text[] default '{}')
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('n', count(*), 'v', coalesce(sum(version), 0), 'at', max(updated_at))
  from public.docs
  where parent = any(coalesce(parents, '{}')) or path = any(coalesce(paths, '{}'))
$$;

-- Only the server (the api function, with the service key) may call it, as the other document functions.
revoke all on function public.doc_stamp(text[], text[]) from public, anon, authenticated;
grant execute on function public.doc_stamp(text[], text[]) to service_role;
