-- Pricing plans paid through Paystack: monthly video and screenshot allowances, the one-time Launch
-- pack, prepaid M-PESA periods, customer logos and priority rendering. Safe to run more than once.
-- The old Paddle columns and the old subscriptions table are left in place, but no longer used.

-- profiles.plan is now a plan given by hand (Enterprise, or a gift). Paid plans come from payments.
-- To set up an Enterprise customer:
--   update profiles set plan = 'enterprise', custom_videos = 500, custom_screenshots = 2000 where email = '...';
alter table public.profiles drop constraint if exists profiles_plan_check;
update public.profiles set plan = 'standard' where plan = 'starter';
alter table public.profiles add constraint profiles_plan_check check (plan in ('free', 'standard', 'premium', 'enterprise'));
alter table public.profiles add column if not exists custom_videos int;
alter table public.profiles add column if not exists custom_screenshots int;
alter table public.profiles add column if not exists paystack_customer_code text;
alter table public.profiles add column if not exists logo_url text;
create index if not exists profiles_paystack_customer_idx on public.profiles (paystack_customer_code);

-- One row per checkout and per renewal. A paid row gives access from period_start to period_end (plans)
-- or adds to the balance (packs), so access never depends on the order webhooks arrive in.
create table if not exists public.payments (
  reference text primary key,
  user_id uuid references public.profiles (id) on delete set null,
  email text not null,
  product text not null check (product in ('pack', 'standard', 'premium')),
  cycle text check (cycle in ('monthly', 'yearly')),
  renews boolean not null default false,       -- paid by a subscription that charges again
  amount bigint not null,                      -- in cents
  currency text not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded', 'mismatch')),
  pack_videos int not null default 0,
  pack_screenshots int not null default 0,
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists payments_user_idx on public.payments (user_id, status);
create index if not exists payments_email_idx on public.payments (email, created_at desc);

-- Whether a card plan will charge again. Access itself comes from payments.
create table if not exists public.paystack_subscriptions (
  code text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan text not null check (plan in ('standard', 'premium')),
  cycle text not null check (cycle in ('monthly', 'yearly')),
  status text not null default 'active',       -- active | non-renewing | attention | cancelled | completed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists paystack_subscriptions_user_idx on public.paystack_subscriptions (user_id);

-- Server only: no policies, so only the service role can read or write.
alter table public.payments enable row level security;
alter table public.paystack_subscriptions enable row level security;
grant select, insert, update, delete on public.payments, public.paystack_subscriptions to service_role;

-- Usage: kind is video, screenshot or analysis; a 60-second video is 2 units; source is what paid for it.
alter table public.usage_events add column if not exists units int not null default 1;
alter table public.usage_events add column if not exists source text not null default 'plan';

-- What is left of a user's packs.
create or replace function public.pack_balance(p_user_id uuid, p_kind text)
returns int
language sql stable
security definer set search_path = ''
as $$
  select greatest(0,
    coalesce((select sum(case p_kind when 'video' then pack_videos else pack_screenshots end)
              from public.payments where user_id = p_user_id and product = 'pack' and status = 'paid'), 0)
    - coalesce((select sum(units) from public.usage_events
                where user_id = p_user_id and kind = p_kind and source = 'pack'), 0))::int;
$$;

-- {"videos": used, "screenshots": used, "pack_videos": left, "pack_screenshots": left}
create or replace function public.usage_summary(p_user_id uuid, p_since timestamptz)
returns jsonb
language sql stable
security definer set search_path = ''
as $$
  select jsonb_build_object(
    'videos', coalesce(sum(units) filter (where kind = 'video'), 0),
    'screenshots', coalesce(sum(units) filter (where kind = 'screenshot'), 0),
    'pack_videos', public.pack_balance(p_user_id, 'video'),
    'pack_screenshots', public.pack_balance(p_user_id, 'screenshot'))
  from public.usage_events
  where user_id = p_user_id and source = 'plan' and created_at >= p_since;
$$;

-- Atomically charges p_units to the first source in p_sources ('plan', 'pack') that can cover them.
-- Returns {"allowed": bool, "source": text|null, "event_id": bigint|null}.
create or replace function public.consume_usage(
  p_user_id uuid, p_kind text, p_url text, p_units int, p_since timestamptz, p_limit int, p_sources text[]
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  src text;
  room int;
  new_id bigint;
begin
  -- Serialise concurrent requests from the same user.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  foreach src in array p_sources loop
    if src = 'pack' then
      room := public.pack_balance(p_user_id, p_kind);
    else
      select p_limit - coalesce(sum(units), 0) into room
      from public.usage_events
      where user_id = p_user_id and kind = p_kind and source = 'plan' and created_at >= p_since;
    end if;
    if room >= p_units then
      insert into public.usage_events (user_id, kind, url, units, source)
      values (p_user_id, p_kind, p_url, p_units, src)
      returning id into new_id;
      return jsonb_build_object('allowed', true, 'source', src, 'event_id', new_id);
    end if;
  end loop;
  return jsonb_build_object('allowed', false, 'source', null, 'event_id', null);
end;
$$;

revoke all on function public.pack_balance(uuid, text) from public, anon, authenticated;
revoke all on function public.usage_summary(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.consume_usage(uuid, text, text, int, timestamptz, int, text[]) from public, anon, authenticated;
grant execute on function public.pack_balance(uuid, text) to service_role;
grant execute on function public.usage_summary(uuid, timestamptz) to service_role;
grant execute on function public.consume_usage(uuid, text, text, int, timestamptz, int, text[]) to service_role;

-- Videos: Premium renders first, can carry the customer's logo, and a failed video is given back.
alter table public.render_jobs add column if not exists priority int not null default 0;
alter table public.render_jobs add column if not exists logo_url text;
alter table public.render_jobs add column if not exists usage_event_id bigint;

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
    order by priority desc, created_at
    limit 1
    for update skip locked
  )
  returning j.*;
end;
$$;

create or replace function public.refund_failed_render()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.usage_events where id = new.usage_event_id;
  return new;
end;
$$;
revoke all on function public.refund_failed_render() from public, anon, authenticated;

drop trigger if exists refund_failed_render on public.render_jobs;
create trigger refund_failed_render
  after update of status on public.render_jobs
  for each row when (new.status = 'failed' and old.status <> 'failed' and new.usage_event_id is not null)
  execute function public.refund_failed_render();

-- Public bucket for customer logos (uploads go through the server).
insert into storage.buckets (id, name, public)
values ('logos', 'logos', true)
on conflict (id) do update set public = true;
