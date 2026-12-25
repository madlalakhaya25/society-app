-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
--
-- 2.88.2 (the security review of #343): doc_stamp now also says WHICH documents it counted, not only how many, the sum of their
-- versions and the latest change. Since 2.88.2 the server keeps whole-collection reads in memory while the stamp stays the same
-- (lib/kept.js), so the stamp must change whenever the set of documents changes. Count, version sum and latest time could in theory
-- stay the same when one record is deleted and another created with a version that makes up the sum. Two more numbers close that:
--   p  the sum of hashtext(path): changes when a different document is in the set
--   h  bit_xor of hashtext(path, ':', version): changes when any one document's version changes, whichever it is
-- Only numbers come back, never what a document holds. The old keys (n, v, at) are kept, so the hold check (adminmembers.js holdStamp)
-- and kept.js read the answer as before; a stamp saved before this has no p or h, so the first check after it runs in full once.

create or replace function public.doc_stamp(parents text[] default '{}', paths text[] default '{}')
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'n', count(*),
    'v', coalesce(sum(version), 0),
    'at', max(updated_at),
    'p', coalesce(sum(hashtext(path)::bigint), 0),
    'h', coalesce(bit_xor(hashtext(path || ':' || version::text)), 0))
  from public.docs
  where parent = any(coalesce(parents, '{}')) or path = any(coalesce(paths, '{}'))
$$;

-- Only the server (the api function, with the service key) may call it, as the other document functions.
revoke all on function public.doc_stamp(text[], text[]) from public, anon, authenticated;
grant execute on function public.doc_stamp(text[], text[]) to service_role;
