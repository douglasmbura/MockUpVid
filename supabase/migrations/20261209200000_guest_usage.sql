-- Guest (signed-out) capture tracking, used while sign-in is switched off.
-- Visitors are identified by a salted hash of their IP address, never the raw IP.

create table if not exists public.guest_usage (
  id bigint generated always as identity primary key,
  visitor_hash text not null,
  url text not null,
  created_at timestamptz not null default now()
);
create index if not exists guest_usage_visitor_created_idx on public.guest_usage (visitor_hash, created_at desc);
create index if not exists guest_usage_created_idx on public.guest_usage (created_at desc);

-- No policies: only the service role (server code) can read or write.
alter table public.guest_usage enable row level security;

-- Atomically enforce per-visitor and global daily limits and record a guest capture.
-- Returns {"allowed": bool, "reason": "visitor"|"global"|null, "event_id": bigint|null}.
create or replace function public.consume_guest_capture(
  p_visitor_hash text, p_url text, p_per_visitor int, p_total int
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  visitor_used int;
  total_used int;
  new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('guest_usage', 0));

  select count(*) into total_used from public.guest_usage where created_at >= day_start;
  if total_used >= p_total then
    return jsonb_build_object('allowed', false, 'reason', 'global', 'event_id', null);
  end if;

  select count(*) into visitor_used from public.guest_usage
  where visitor_hash = p_visitor_hash and created_at >= day_start;
  if visitor_used >= p_per_visitor then
    return jsonb_build_object('allowed', false, 'reason', 'visitor', 'event_id', null);
  end if;

  insert into public.guest_usage (visitor_hash, url) values (p_visitor_hash, p_url) returning id into new_id;
  return jsonb_build_object('allowed', true, 'reason', null, 'event_id', new_id);
end;
$$;

revoke all on function public.consume_guest_capture(text, text, int, int) from public, anon, authenticated;
grant execute on function public.consume_guest_capture(text, text, int, int) to service_role;
