import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { GUEST_LIMITS } from "@/lib/features";

export type GuestCredit =
  | { allowed: true; eventId: number | null; refund: () => Promise<void> }
  | { allowed: false; reason: "visitor" | "global" };

/** Salted hash of the caller's IP so raw addresses are never stored. */
export function visitorHash(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "unknown";
  const salt = process.env.GUEST_HASH_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "mockupvid";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

// Fallback when the guest_usage migration hasn't been run: per-server-instance counters.
// Weaker than the database (each serverless instance counts separately), but never unlimited.
type Memory = { day: string; total: number; perVisitor: Map<string, number>; recent: Map<string, number> };
const memory: Memory = { day: "", total: 0, perVisitor: new Map(), recent: new Map() };

function today() {
  return new Date().toISOString().slice(0, 10);
}

function memoryConsume(visitor: string, url: string): GuestCredit {
  if (memory.day !== today()) {
    memory.day = today();
    memory.total = 0;
    memory.perVisitor.clear();
    memory.recent.clear();
  }
  if (memory.total >= GUEST_LIMITS.totalPerDay) return { allowed: false, reason: "global" };
  const used = memory.perVisitor.get(visitor) ?? 0;
  if (used >= GUEST_LIMITS.perVisitorPerDay) return { allowed: false, reason: "visitor" };
  memory.total += 1;
  memory.perVisitor.set(visitor, used + 1);
  memory.recent.set(`${visitor}|${url}`, Date.now());
  return {
    allowed: true,
    eventId: null,
    refund: async () => {
      memory.total = Math.max(0, memory.total - 1);
      memory.perVisitor.set(visitor, Math.max(0, (memory.perVisitor.get(visitor) ?? 1) - 1));
      memory.recent.delete(`${visitor}|${url}`);
    },
  };
}

function adminOrNull() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

/** Checks the guest's daily limits and records a capture. */
export async function consumeGuestCapture(visitor: string, url: string): Promise<GuestCredit> {
  const admin = adminOrNull();
  if (!admin) return memoryConsume(visitor, url);

  const { data, error } = await admin.rpc("consume_guest_capture", {
    p_visitor_hash: visitor,
    p_url: url,
    p_per_visitor: GUEST_LIMITS.perVisitorPerDay,
    p_total: GUEST_LIMITS.totalPerDay,
  });
  if (error) {
    console.warn("consume_guest_capture unavailable, using in-memory limits:", error.message);
    return memoryConsume(visitor, url);
  }

  const result = data as { allowed: boolean; reason: "visitor" | "global" | null; event_id: number | null };
  if (!result.allowed) return { allowed: false, reason: result.reason ?? "visitor" };
  return {
    allowed: true,
    eventId: result.event_id,
    refund: async () => {
      if (result.event_id) await admin.from("guest_usage").delete().eq("id", result.event_id);
    },
  };
}

/**
 * Turns a visitor's unused analysis of a site (recorded as `from`) into the credit for `to`, so the
 * first screenshots or video after an analysis don't count twice. Null when there isn't one.
 */
export async function claimGuestUsage(visitor: string, from: string, to: string, minutes: number): Promise<GuestCredit | null> {
  const cutoff = Date.now() - minutes * 60_000;
  const seen = memory.recent.get(`${visitor}|${from}`);
  if (seen && seen >= cutoff) {
    memory.recent.delete(`${visitor}|${from}`);
    memory.recent.set(`${visitor}|${to}`, Date.now());
    return {
      allowed: true,
      eventId: null,
      refund: async () => {
        memory.recent.delete(`${visitor}|${to}`);
        memory.recent.set(`${visitor}|${from}`, seen);
      },
    };
  }

  const admin = adminOrNull();
  if (!admin) return null;
  const { data: row } = await admin
    .from("guest_usage")
    .select("id, created_at")
    .eq("visitor_hash", visitor)
    .eq("url", from)
    .gte("created_at", new Date(cutoff).toISOString())
    .limit(1)
    .maybeSingle();
  if (!row) return null;
  // Matching on the old value again means two requests can't claim the same analysis.
  const { data: claimed } = await admin
    .from("guest_usage")
    .update({ url: to, created_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("url", from)
    .select("id");
  if (!claimed?.length) return null;
  return {
    allowed: true,
    eventId: row.id,
    refund: async () => {
      await admin.from("guest_usage").update({ url: from, created_at: row.created_at }).eq("id", row.id);
    },
  };
}

/** True if this visitor captured this URL in the last `minutes` (navigation rides on that capture). */
export async function guestRecentlyCaptured(visitor: string, url: string, minutes = 15): Promise<boolean> {
  const cutoff = Date.now() - minutes * 60_000;
  const seen = memory.recent.get(`${visitor}|${url}`);
  if (seen && seen >= cutoff) return true;

  const admin = adminOrNull();
  if (!admin) return false;
  const { count, error } = await admin
    .from("guest_usage")
    .select("id", { count: "exact", head: true })
    .eq("visitor_hash", visitor)
    .eq("url", url)
    .gte("created_at", new Date(cutoff).toISOString());
  return !error && !!count;
}

export function guestLimitMessage(reason: "visitor" | "global"): string {
  return reason === "global"
    ? "MockupVid has hit today's free capture limit. Please try again tomorrow."
    : `You've used today's ${GUEST_LIMITS.perVisitorPerDay} free captures. Please come back tomorrow.`;
}
