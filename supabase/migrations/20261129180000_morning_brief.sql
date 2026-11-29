-- Morning brief in Telegram at 9:00 Dushanbe (04:00 UTC; Dushanbe has no daylight saving).
-- last_brief_on keeps a retried run from sending the same morning twice.
alter table tv.devices add column last_brief_on date;

select cron.schedule(
  'tv-morning-brief',
  '0 4 * * *',
  $job$
  select net.http_post(
    url := (select value from tv.config where key = 'project_url') || '/functions/v1/tv-brief',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-region', 'ap-northeast-1',
      'x-cron-secret', (select value from tv.config where key = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);
