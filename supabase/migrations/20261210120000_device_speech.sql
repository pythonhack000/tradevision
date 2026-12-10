-- The language and manners a person picked on the site, used for their Telegram messages.
alter table tv.devices
  add column if not exists lang text not null default 'ru' check (lang in ('ru', 'en')),
  add column if not exists voice text not null default 'savage' check (voice in ('savage', 'clean'));
