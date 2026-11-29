-- Open trades from «Хочу войти», mirrored from the browser so the minute checker can close them at
-- the stop or the take while the site is closed, and tell the person in Telegram.
create table tv.positions (
  key_hash text not null references tv.devices (key_hash) on delete cascade,
  id uuid not null,
  account_name text not null check (char_length(account_name) between 1 and 60),
  symbol text not null check (symbol ~ '^[A-Z0-9]{3,15}$'),
  side text not null check (side in ('long', 'short')),
  entry numeric not null check (entry > 0),
  stop numeric not null check (stop > 0),
  take numeric not null check (take >= 0),
  units numeric not null check (units > 0),
  gate text not null check (gate in ('go', 'no_go')),
  opened_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  exit_price numeric,
  exit_reason text check (exit_reason in ('take', 'stop')),
  pnl numeric,
  closed_at timestamptz,
  primary key (key_hash, id)
);

create index positions_open_symbol_idx on tv.positions (symbol) where status = 'open';

alter table tv.positions enable row level security;
