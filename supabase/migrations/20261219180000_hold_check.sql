-- 2.30.0: the hold check runs every 15 minutes from the database's own job, so a member is put on hold soon after their due time
-- even when nobody opens the app (before, it ran only when a member signed in or an admin opened the site). It uses the cron key
-- of 2.29.0 (20261219120000_cron_key.sql): the api's holdCheck refuses a call without it. A society with no open contribution
-- (and none closed in the last 10 days) reads almost nothing, so this costs very little.
select cron.unschedule(jobid) from cron.job where jobname = 'hold-check';
select cron.schedule('hold-check', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api',
    body := '{"fn":"holdCheck"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', public.server_secret('cron_key')),
    timeout_milliseconds := 20000
  );
$$);
