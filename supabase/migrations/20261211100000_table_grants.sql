-- Explicit table grants.
-- Supabase projects created after May 30, 2026 (and all projects from Oct 30, 2026) no longer
-- grant new public tables to the API roles automatically. Without these, every query from the
-- app and the render worker fails with "permission denied for table ..." (Postgres 42501).
-- Safe to run more than once. Row Level Security still decides which rows a user can see.

grant usage on schema public to anon, authenticated, service_role;

-- Server code (service role) reads and writes everything.
grant select, insert, update, delete on
  public.profiles, public.subscriptions, public.usage_events, public.guest_usage, public.render_jobs
  to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Signed-in users read their own rows through the RLS policies on these tables.
grant select on public.profiles, public.subscriptions, public.usage_events to authenticated;

-- guest_usage and render_jobs stay server-only: no grants to anon or authenticated.
