-- Copyright (c) 2026 Khaya Madlala. All rights reserved.
-- Hardening from the Supabase security advisor.

-- Fix the function's search path, so it cannot be redirected to look-alike functions.
alter function public.jsonb_deep_merge(jsonb, jsonb) set search_path = public, pg_catalog;

-- "Enable RLS on new tables automatically" (a project setting) adds this helper. Only the database
-- itself should run it, never a browser.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
