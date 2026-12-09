-- Lilith's news calls are recorded and graded when the crypto news cache refreshes, which used to happen
-- only when someone opened the news screen. An hourly refresh keeps the forward record going on its own:
-- a new call at most every 6 hours, each graded against BTC 24 hours later.
select cron.schedule(
  'tv-news-refresh',
  '7 * * * *',
  $job$
  select net.http_post(
    url := (select value from tv.config where key = 'project_url') || '/functions/v1/tv-news',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'ap-northeast-1'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);
