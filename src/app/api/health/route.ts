import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AUTH_ENABLED } from "@/lib/features";
import { cardCurrency } from "@/lib/paystack";
import { firecrawlStatus } from "@/lib/firecrawl";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLES = ["profiles", "usage_events", "guest_usage", "render_jobs", "music_tracks"] as const;

/**
 * Setup check: reports which pieces are configured and reachable, never any secret values.
 * Open /api/health after a deploy to see what still needs doing.
 */
export async function GET() {
  const env = {
    supabaseUrl: !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseServiceKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    firecrawl: !!process.env.FIRECRAWL_API_KEY,
    /** Without this, briefs and scripts come from Firecrawl's extraction and simple templates. */
    claudeScripts: !!process.env.ANTHROPIC_API_KEY,
    turnstile: !!process.env.TURNSTILE_SECRET_KEY,
  };

  const firecrawl = env.firecrawl ? await firecrawlStatus() : { ok: false, problem: "FIRECRAWL_API_KEY is not set" };
  const tables: Record<string, string> = {};
  let worker: Record<string, unknown> = { status: "unknown" };
  let music: Record<string, unknown> = { status: "unknown" };

  if (env.supabaseUrl && env.supabaseServiceKey) {
    const admin = createAdminClient();
    await Promise.all(
      TABLES.map(async (t) => {
        const { error } = await admin.from(t).select("*", { count: "exact", head: true });
        tables[t] = !error
          ? "ok"
          : error.code === "42501"
            ? "permission denied: run supabase/migrations/20261211100000_table_grants.sql"
            : error.code === "42P01" || error.code === "PGRST205"
              ? "missing: run its migration"
              : `error: ${error.message || error.code}`;
      }),
    );

    if (tables.music_tracks === "ok") {
      const { count } = await admin.from("music_tracks").select("id", { count: "exact", head: true }).eq("enabled", true);
      music = {
        status: count ? "ok" : "empty: the render worker imports the library when it starts (takes a few minutes)",
        tracks: count ?? 0,
      };
    }

    if (tables.render_jobs === "ok") {
      const [{ count: queued }, { data: last }] = await Promise.all([
        admin.from("render_jobs").select("id", { count: "exact", head: true }).eq("status", "queued"),
        admin
          .from("render_jobs")
          .select("status, heartbeat_at, created_at, error")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const oldestQueued = await admin
        .from("render_jobs")
        .select("created_at")
        .eq("status", "queued")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      const waitingSec = oldestQueued.data ? Math.round((Date.now() - Date.parse(oldestQueued.data.created_at)) / 1000) : 0;
      // Workers report in every 15 s; the table is optional (migration 20261211120000).
      const beats = await admin
        .from("worker_heartbeats")
        .select("last_seen, started_at, jobs_done, last_error")
        .order("last_seen", { ascending: false })
        .limit(1)
        .maybeSingle();
      const beat = beats.data;
      const seenSec = beat ? Math.round((Date.now() - Date.parse(beat.last_seen)) / 1000) : null;
      const online = seenSec !== null && seenSec < 60;
      worker = {
        status: beats.error
          ? waitingSec > 60
            ? "not picking up jobs: check the Railway worker logs (run migration 20261211120000 for worker status)"
            : "ok"
          : !beat
            ? "never connected: the worker isn't running, or its SUPABASE_URL / key point elsewhere"
            : !online
              ? "offline: last seen " + seenSec + "s ago, check the Railway deploy"
              : beat.last_error && waitingSec > 60
                ? "running but failing: " + beat.last_error
                : "ok",
        lastSeenSec: seenSec,
        jobsDone: beat?.jobs_done ?? null,
        lastError: beat?.last_error ?? null,
        queued: queued ?? 0,
        oldestQueuedSec: waitingSec,
        lastJob: last ? { status: last.status, lastHeartbeat: last.heartbeat_at, error: last.error } : null,
      };
    }
  }

  // Only matters once sign-in, and with it the paid plans, is switched on.
  let billing: Record<string, unknown> = { status: "off: set NEXT_PUBLIC_AUTH_ENABLED=true to sell plans" };
  if (AUTH_ENABLED) {
    const key = process.env.PAYSTACK_SECRET_KEY;
    const problems = [];
    if (!key) problems.push("PAYSTACK_SECRET_KEY is not set");
    if (env.supabaseUrl && env.supabaseServiceKey) {
      const { error } = await createAdminClient().from("payments").select("*", { count: "exact", head: true });
      if (error) problems.push("run supabase/migrations/20261226100000_paystack_plans.sql");
    }
    billing = { status: problems.join("; ") || "ok", mode: !key ? null : key.startsWith("sk_live_") ? "live" : "test", cardCurrency: cardCurrency() };
  }

  const ok = firecrawl.ok && env.supabaseUrl && env.supabaseServiceKey && Object.values(tables).every((v) => v === "ok") && (!AUTH_ENABLED || billing.status === "ok");
  return NextResponse.json({ ok, env, firecrawl, tables, worker, music, billing }, { headers: { "cache-control": "no-store" } });
}
