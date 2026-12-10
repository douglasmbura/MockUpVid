-- Video render jobs, processed by the render worker (worker/), plus public storage for outputs.

create table if not exists public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  visitor_hash text,
  url text not null,
  style text not null default 'clean',
  aspect text not null default '16:9' check (aspect in ('16:9', '9:16', '1:1')),
  watermark boolean not null default true,
  status text not null default 'queued'
    check (status in ('queued', 'capturing', 'rendering', 'uploading', 'done', 'failed')),
  progress int not null default 0 check (progress between 0 and 100),
  stage text,
  error text,
  title text,
  outputs jsonb not null default '{}'::jsonb,       -- {"mp4": url, "gif": url, "poster": url, "pages": [...]}
  is_public boolean not null default true,          -- share page visible
  attempts int not null default 0,
  worker_id text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  heartbeat_at timestamptz,
  finished_at timestamptz
);
create index if not exists render_jobs_status_created_idx on public.render_jobs (status, created_at);
create index if not exists render_jobs_user_idx on public.render_jobs (user_id, created_at desc);

-- Server code (service role) does all reads and writes; the API exposes only safe fields.
alter table public.render_jobs enable row level security;

-- Claim the oldest queued job (or one whose worker stopped heartbeating for 3 minutes).
create or replace function public.claim_render_job(p_worker_id text)
returns setof public.render_jobs
language plpgsql
security definer set search_path = ''
as $$
begin
  return query
  update public.render_jobs j
  set status = 'capturing', progress = 1, stage = 'Starting', worker_id = p_worker_id,
      started_at = coalesce(j.started_at, now()), heartbeat_at = now(), attempts = j.attempts + 1
  where j.id = (
    select id from public.render_jobs
    where (status = 'queued')
       or (status in ('capturing', 'rendering', 'uploading') and heartbeat_at < now() - interval '3 minutes' and attempts < 3)
    order by created_at
    limit 1
    for update skip locked
  )
  returning j.*;
end;
$$;

revoke all on function public.claim_render_job(text) from public, anon, authenticated;
grant execute on function public.claim_render_job(text) to service_role;

-- Public bucket for rendered videos, GIFs and posters.
insert into storage.buckets (id, name, public)
values ('renders', 'renders', true)
on conflict (id) do update set public = true;
