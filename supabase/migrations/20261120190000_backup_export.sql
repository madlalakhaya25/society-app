-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
-- Everything stored for one society, for the nightly backup to the owner's Google Drive. Server only.
create or replace function public.doc_export(sid text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', path, 'data', data) order by path), '[]'::jsonb)
  from public.docs
  where path = 'societies/' || sid or path like 'societies/' || sid || '/%'
$$;
revoke all on function public.doc_export(text) from public, anon, authenticated;
grant execute on function public.doc_export(text) to service_role;
