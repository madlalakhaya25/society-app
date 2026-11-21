-- Keep the api server warm: a tiny ping every 5 minutes, so the first member of the day does not wait for it
-- to start. Runs inside the database (pg_cron + pg_net), so it costs nothing extra on the free plan.
create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'keep-api-warm';
select cron.schedule('keep-api-warm', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api',
    body := '{"fn":"ping"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
$$);
