import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLES = ["profiles", "usage_events", "guest_usage", "render_jobs"] as const;

/**
 * Setup check: reports which pieces are configured and reachable, never any secret values.
 * Open /api/health after a deploy to see what still needs doing.
 */
export async function GET() {
  const env = {
    supabaseUrl: !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseServiceKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    firecrawl: !!process.env.FIRECRAWL_API_KEY,
    turnstile: !!process.env.TURNSTILE_SECRET_KEY,
  };

  const tables: Record<string, string> = {};
  let worker: Record<string, unknown> = { status: "unknown" };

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
      worker = {
        status: waitingSec > 60 ? "not picking up jobs: check the Railway worker logs" : "ok",
        queued: queued ?? 0,
        oldestQueuedSec: waitingSec,
        lastJob: last ? { status: last.status, lastHeartbeat: last.heartbeat_at, error: last.error } : null,
      };
    }
  }

  const ok = env.supabaseUrl && env.supabaseServiceKey && Object.values(tables).every((v) => v === "ok");
  return NextResponse.json({ ok, env, tables, worker }, { headers: { "cache-control": "no-store" } });
}
