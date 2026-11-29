-- Alerts carry why they were set and the price at that moment, for a useful Telegram message.
alter table tv.alerts
  add column note text check (char_length(note) <= 200),
  add column base_price numeric check (base_price > 0);

insert into tv.config (key, value) values ('site_url', 'https://pythonhack000.github.io/tradevision/')
on conflict (key) do nothing;
