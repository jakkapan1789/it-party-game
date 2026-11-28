-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- The game server connects with the service (secret) key, which bypasses RLS.
-- RLS is switched on with no policies, so the public anon key can read/write nothing here.

-- question banks + packages, one JSON document each ('game1-questions', 'game2-questions', 'packages')
create table if not exists public.docs (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- one row per game, rewritten after every reveal
create table if not exists public.reports (
  id text primary key,
  started_at bigint not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists reports_started_at on public.reports (started_at desc);

alter table public.docs enable row level security;
alter table public.reports enable row level security;

-- public bucket for question images (the server also creates it on boot if missing)
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do nothing;
