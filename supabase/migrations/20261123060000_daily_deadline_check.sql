-- Every night at midnight South African time (22:00 UTC) the database tells the api to write the registration-fee
-- deadline line in the activity log. The call changes nothing else and does nothing twice in one day.
select cron.unschedule(jobid) from cron.job where jobname = 'daily-deadline-check';
select cron.schedule('daily-deadline-check', '0 22 * * *', $$
  select net.http_post(
    url := 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api',
    body := '{"fn":"dailyCheck"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
$$);
