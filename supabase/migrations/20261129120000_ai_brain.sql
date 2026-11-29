-- AI brain: per-person memory, shared knowledge base, usage limits and provider cooldowns.
-- Lives in the private "tv" schema next to the alerts; only Edge Functions read or write it.

create extension if not exists vector with schema extensions;

-- Personal rows belong to one device; shared rows (the knowledge base) belong to nobody.
create table tv.memories (
  id uuid primary key default gen_random_uuid(),
  key_hash text references tv.devices (key_hash) on delete cascade,
  scope text not null check (scope in ('personal', 'shared')),
  kind text not null check (kind in ('note', 'fact', 'conclusion', 'lesson', 'style', 'knowledge')),
  text text not null check (char_length(text) between 1 and 1000),
  symbol text check (symbol ~ '^[A-Z0-9]{3,15}$'),
  source_id text check (char_length(source_id) <= 100),
  embedding extensions.vector(384) not null,
  created_at timestamptz not null default now(),
  check ((scope = 'shared') = (key_hash is null))
);

-- Journal notes, knowledge cards and the style profile are upserted by their source id.
create unique index memories_source_idx on tv.memories (coalesce(key_hash, '*'), scope, source_id)
  where source_id is not null;
create index memories_owner_recent_idx on tv.memories (key_hash, created_at desc);
create index memories_embedding_idx on tv.memories using hnsw (embedding extensions.vector_cosine_ops);

-- One row per bucket per day; bucket is a device key hash or '*' for the whole site.
create table tv.ai_usage (
  bucket text not null,
  day date not null,
  day_count integer not null default 0,
  minute_start timestamptz not null default now(),
  minute_count integer not null default 0,
  primary key (bucket, day)
);

-- A provider that answered 429 is skipped until its cooldown ends.
create table tv.ai_provider_state (
  provider text primary key,
  cooled_until timestamptz not null
);

insert into tv.config (key, value) values
  ('admin_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

alter table tv.memories enable row level security;
alter table tv.ai_usage enable row level security;
alter table tv.ai_provider_state enable row level security;
