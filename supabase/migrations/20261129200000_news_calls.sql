-- Lilith's crypto news calls with the BTC price, graded against BTC a day later.
create table tv.news_calls (
  id bigint generated always as identity primary key,
  made_at timestamptz not null default now(),
  direction text not null check (direction in ('up', 'down', 'flat')),
  btc_from numeric not null check (btc_from > 0),
  btc_to numeric,
  outcome text check (outcome in ('hit', 'miss')),
  graded_at timestamptz
);

alter table tv.news_calls enable row level security;
