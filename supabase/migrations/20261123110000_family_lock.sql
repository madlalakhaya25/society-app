-- From 19:01 South African time on 23 November 2026 (17:01 UTC) members can no longer add or change people on their
-- family list. Admins can still do it. The server checks this time on every family change.
update public.docs
set data = jsonb_set(data, '{familyLockAt}', '{"$date":"2026-11-23T17:01:00.000Z"}'::jsonb)
where path = 'societies/busizwe-phuthuma';
