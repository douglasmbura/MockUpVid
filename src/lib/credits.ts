import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";
import { AUTH_ENABLED } from "@/lib/features";
import { claimGuestUsage, consumeGuestCapture, guestLimitMessage, guestRecentlyCaptured, visitorHash } from "@/lib/guest";
import type { PlanId } from "@/lib/plans";

export type Credit = {
  userId: string | null;
  visitor: string;
  plan: PlanId | "guest";
  refund: () => Promise<void>;
  usage: Record<string, unknown>;
};

/** How an analysis is recorded until screenshots or a video use it. */
const analysisKey = (url: string) => `analyze:${url}`;
/** How long an analysis covers the first screenshots or video, and script rewrites. */
const ANALYSIS_MINUTES = 6 * 60;

type Charge = Promise<{ credit: Credit } | { response: NextResponse }>;

/** Charges for studying a website. The credit then also covers the first screenshots or video of it. */
export const chargeAnalysis = (request: Request, url: string): Charge => charge(request, analysisKey(url));

/** Charges one capture for `url`, or uses the caller's recent analysis of it. */
export const chargeCapture = (request: Request, url: string): Charge => charge(request, url, analysisKey(url));

/** True if the caller analyzed or captured this website in the last few hours. */
export async function recentlyUsed(request: Request, url: string): Promise<boolean> {
  if (!AUTH_ENABLED) {
    const visitor = visitorHash(request);
    return (
      (await guestRecentlyCaptured(visitor, analysisKey(url), ANALYSIS_MINUTES)) || (await guestRecentlyCaptured(visitor, url, ANALYSIS_MINUTES))
    );
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { count } = await createAdminClient()
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .in("url", [url, analysisKey(url)])
    .gte("created_at", new Date(Date.now() - ANALYSIS_MINUTES * 60_000).toISOString());
  return !!count;
}

/**
 * Charges one credit: the user's monthly plan when sign-in is on, otherwise the guest daily limits.
 * `claim` names an earlier charge to use up first. Returns a ready error response when not allowed.
 */
async function charge(request: Request, url: string, claim?: string): Charge {
  const visitor = visitorHash(request);

  if (!AUTH_ENABLED) {
    const guest = (claim && (await claimGuestUsage(visitor, claim, url, ANALYSIS_MINUTES))) || (await consumeGuestCapture(visitor, url));
    if (!guest.allowed) return { response: jsonError(429, guestLimitMessage(guest.reason), { code: "guest_limit" }) };
    return { credit: { userId: null, visitor, plan: "guest", refund: guest.refund, usage: { guest: true } } };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { response: jsonError(401, "Sign in to capture a website.", { code: "auth_required" }) };

  const admin = createAdminClient();
  const account = await getAccountSummary(admin, user.id);
  if (claim) {
    const { data: row } = await admin
      .from("usage_events")
      .select("id, created_at")
      .eq("user_id", user.id)
      .eq("url", claim)
      .gte("created_at", new Date(Date.now() - ANALYSIS_MINUTES * 60_000).toISOString())
      .limit(1)
      .maybeSingle();
    const { data: claimed } = row
      ? await admin.from("usage_events").update({ url, created_at: new Date().toISOString() }).eq("id", row.id).eq("url", claim).select("id")
      : { data: null };
    if (row && claimed?.length) {
      return {
        credit: {
          userId: user.id,
          visitor,
          plan: account.plan,
          refund: async () => {
            await admin.from("usage_events").update({ url: claim, created_at: row.created_at }).eq("id", row.id);
          },
          usage: { used: account.used, limit: account.limit, plan: account.plan },
        },
      };
    }
  }
  const { data, error } = await admin.rpc("consume_capture", { p_user_id: user.id, p_url: url, p_limit: account.limit });
  if (error) {
    console.error("consume_capture failed", error);
    return { response: jsonError(500, "Could not check your usage. Please try again.") };
  }
  const result = data as { allowed: boolean; used: number; event_id: number | null };
  if (!result.allowed) {
    return {
      response: jsonError(402, "You've used all captures on your plan this month.", {
        code: "limit_reached",
        plan: account.plan,
        limit: account.limit,
      }),
    };
  }
  return {
    credit: {
      userId: user.id,
      visitor,
      plan: account.plan,
      refund: async () => {
        if (result.event_id) await admin.from("usage_events").delete().eq("id", result.event_id);
      },
      usage: { used: result.used, limit: account.limit, plan: account.plan },
    },
  };
}
