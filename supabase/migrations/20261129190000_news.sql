-- News: cached upstream feeds (calendar, crypto headlines) and the pre-news warnings already sent.
create table tv.news_cache (
  key text primary key,
  body jsonb not null,
  fetched_at timestamptz not null default now()
);

create table tv.news_warnings (
  key_hash text not null references tv.devices (key_hash) on delete cascade,
  event_key text not null,
  sent_at timestamptz not null default now(),
  primary key (key_hash, event_key)
);

alter table tv.news_cache enable row level security;
alter table tv.news_warnings enable row level security;
