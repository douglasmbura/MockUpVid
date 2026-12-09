-- Accounts, Paddle subscriptions and capture usage for MockUpVid.

-- One profile per auth user. `plan` is the effective plan, written only by the server.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  plan text not null default 'free' check (plan in ('free', 'starter', 'premium')),
  paddle_customer_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id text primary key,                         -- Paddle subscription id (sub_...)
  user_id uuid not null references public.profiles (id) on delete cascade,
  paddle_customer_id text,
  status text not null,                        -- active | trialing | past_due | paused | canceled
  plan text not null check (plan in ('starter', 'premium')),
  price_id text,
  current_period_end timestamptz,
  scheduled_change jsonb,
  last_event_at timestamptz not null,          -- Paddle occurred_at, to ignore out-of-order events
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_user_id_idx on public.subscriptions (user_id);

create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'capture',
  url text not null,
  created_at timestamptz not null default now()
);
create index if not exists usage_events_user_created_idx on public.usage_events (user_id, created_at desc);

-- Row level security: users can read their own rows; all writes go through the service role.
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_events enable row level security;

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "Users read own subscriptions" on public.subscriptions;
create policy "Users read own subscriptions" on public.subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "Users read own usage" on public.usage_events;
create policy "Users read own usage" on public.usage_events
  for select using (auth.uid() = user_id);

-- Create a profile whenever someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users that already exist.
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- Atomically check the monthly limit and record a capture.
-- Returns {"allowed": bool, "used": int, "event_id": bigint|null}. Callable only by the service role.
create or replace function public.consume_capture(p_user_id uuid, p_url text, p_limit int)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  used int;
  new_id bigint;
begin
  -- Serialise concurrent captures for the same user.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select count(*) into used
  from public.usage_events
  where user_id = p_user_id
    and kind = 'capture'
    and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';

  if used >= p_limit then
    return jsonb_build_object('allowed', false, 'used', used, 'event_id', null);
  end if;

  insert into public.usage_events (user_id, kind, url) values (p_user_id, 'capture', p_url)
  returning id into new_id;
  return jsonb_build_object('allowed', true, 'used', used + 1, 'event_id', new_id);
end;
$$;

revoke all on function public.consume_capture(uuid, text, int) from public, anon, authenticated;
grant execute on function public.consume_capture(uuid, text, int) to service_role;
