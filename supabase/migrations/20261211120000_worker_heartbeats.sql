-- Render workers report in every 15 seconds, even when idle, so /api/health can tell
-- "no worker running" apart from "worker running but failing". Safe to run more than once.
create table if not exists public.worker_heartbeats (
  id text primary key,
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  jobs_done int not null default 0,
  last_error text
);
alter table public.worker_heartbeats enable row level security;
grant select, insert, update, delete on public.worker_heartbeats to service_role;
