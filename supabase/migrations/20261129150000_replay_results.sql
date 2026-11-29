-- Bar replay rounds: who called the move (Lilith or the student), on what, and whether it came true.
-- Feeds the personal score and the public "Lilith is right in X%" stat.
create table tv.replay_results (
  id bigint generated always as identity primary key,
  key_hash text not null references tv.devices (key_hash) on delete cascade,
  who text not null check (who in ('lilith', 'student')),
  symbol text not null check (symbol ~ '^[A-Z0-9]{3,15}$'),
  timeframe text not null check (timeframe in ('1m', '5m', '15m', '1H', '4H', '1D')),
  cut_time bigint not null,
  status text not null check (status in ('hit', 'miss')),
  created_at timestamptz not null default now(),
  unique (key_hash, who, symbol, timeframe, cut_time)
);

create index replay_results_who_tf on tv.replay_results (who, timeframe);

alter table tv.replay_results enable row level security;
