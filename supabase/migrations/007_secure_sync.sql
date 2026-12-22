-- SkillTrack 007: only the schedule or a signed-in user can trigger the LeetCode sync.
-- The schedule sends a random secret kept in a private schema that the website's API can't read.
-- Safe to re-run: keeps the existing secret. Deletes no data.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.settings (
  key   text primary key,
  value text not null
);
revoke all on private.settings from public, anon, authenticated;
alter table private.settings enable row level security;  -- no policies: only the database owner (the sync function) can read it

insert into private.settings (key, value)
values ('sync_secret', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- Every 30 minutes, with the secret in a header
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'leetcode-sync';
select cron.schedule(
  'leetcode-sync',
  '*/30 * * * *',
  $job$
  select net.http_post(
    url := 'https://kabbtpgvglxmmkaevbxy.supabase.co/functions/v1/leetcode-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select value from private.settings where key = 'sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);
