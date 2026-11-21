-- A tiny ping to the api server every 6 hours, so the free-plan project never counts as idle and gets paused.
-- Runs inside the database (pg_cron + pg_net), so it costs nothing extra.
create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'keep-api-warm';
select cron.schedule('keep-api-warm', '7 */6 * * *', $$
  select net.http_post(
    url := 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api',
    body := '{"fn":"ping"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
$$);
