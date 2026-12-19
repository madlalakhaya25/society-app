-- 2.29.0: the midnight check (dailyCheck) runs only when the database's own job asks for it. The job reads a key kept in the
-- database's encrypted vault and sends it as "x-cron-key"; the api checks it (lib/app.js cronKeyOk). Nobody has to copy the key.
create or replace function public.server_secret(secret_name text)
returns text language plpgsql security definer set search_path = public, vault as $$
declare s text;
begin
  if secret_name not in ('code_pepper', 'member_session_key', 'cron_key') then raise exception 'unknown secret'; end if;
  select decrypted_secret into s from vault.decrypted_secrets where name = secret_name;
  if s is null then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), secret_name);
    select decrypted_secret into s from vault.decrypted_secrets where name = secret_name;
  end if;
  return s;
end $$;
revoke all on function public.server_secret(text) from public, anon, authenticated;
grant execute on function public.server_secret(text) to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'daily-deadline-check';
select cron.schedule('daily-deadline-check', '0 22 * * *', $$
  select net.http_post(
    url := 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api',
    body := '{"fn":"dailyCheck"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', public.server_secret('cron_key')),
    timeout_milliseconds := 20000
  );
$$);
