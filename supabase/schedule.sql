-- SkillTrack: run the LeetCode sync every 30 minutes. Run once in Supabase SQL Editor.
-- LeetCode only shares each person's last 20 accepted solutions, so frequent runs avoid gaps.
-- The secret header lets the sync function know the call comes from the schedule (see 007_secure_sync.sql).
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
