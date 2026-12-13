-- Promotional videos: AI voice-over, background music and captions. Safe to run more than once.

-- Per-job audio choices. voice / music are null when the user turned them off.
alter table public.render_jobs add column if not exists voice text;
alter table public.render_jobs add column if not exists music text;
alter table public.render_jobs add column if not exists captions boolean not null default false;
-- The marketing script the worker wrote and narrated: {"hook": "...", "pages": [["..."]], "cta": "..."}.
alter table public.render_jobs add column if not exists script jsonb;

-- Curated background music. Filled by the render worker from worker/music/catalog.json
-- (it downloads each track once, levels its loudness and uploads it to the public "library" bucket).
create table if not exists public.music_tracks (
  id text primary key,
  title text not null,
  artist text not null,
  mood text not null,
  duration_sec numeric not null,
  url text not null,
  license text not null,
  source_url text,
  sort int not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists music_tracks_mood_idx on public.music_tracks (mood, sort);
alter table public.music_tracks enable row level security;
grant select, insert, update, delete on public.music_tracks to service_role;

-- Public bucket for music tracks and voice samples.
insert into storage.buckets (id, name, public)
values ('library', 'library', true)
on conflict (id) do update set public = true;
