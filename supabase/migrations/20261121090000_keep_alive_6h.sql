-- The keep-alive ping runs every 6 hours (it first went live at every 5 minutes).
select cron.unschedule(jobid) from cron.job where jobname = 'keep-api-warm';
select cron.schedule('keep-api-warm', '7 */6 * * *', $$
  select net.http_post(
    url := 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api',
    body := '{"fn":"ping"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
$$);
