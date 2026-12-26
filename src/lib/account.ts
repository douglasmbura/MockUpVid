import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { entitlementFrom, type PaidPeriod } from "@/lib/entitlement";
import { PLANS, type AccountSummary } from "@/lib/plans";

type Usage = { videos: number; screenshots: number; pack_videos: number; pack_screenshots: number };

/** The user's plan, this month's usage and pack balance. `admin` must be the service-role client. */
export async function getAccountSummary(
  admin: SupabaseClient<Database>,
  userId: string,
): Promise<AccountSummary & { windowStart: string }> {
  const [profile, payments, subs] = await Promise.all([
    admin.from("profiles").select("plan, custom_videos, custom_screenshots, logo_url").eq("id", userId).maybeSingle(),
    admin.from("payments").select("product, renews, period_start, period_end").eq("user_id", userId).eq("status", "paid").neq("product", "pack"),
    admin.from("paystack_subscriptions").select("plan, status").eq("user_id", userId).in("status", ["active", "attention"]),
  ]);
  // Never fall back to Free because of a database problem: a paying customer would lose their plan.
  const failed = profile.error ?? payments.error ?? subs.error;
  if (failed) throw new Error(`Could not read the account: ${failed.message}`);

  const { plan, windowStart, windowEnd, periodEnd } = entitlementFrom((payments.data ?? []) as PaidPeriod[], profile.data?.plan ?? "free");
  const { data, error } = await admin.rpc("usage_summary", { p_user_id: userId, p_since: windowStart.toISOString() });
  if (error) throw new Error(`Could not read usage: ${error.message}`);
  const usage = data as Usage;

  const own = plan === "enterprise" ? profile.data : null;
  const sub = periodEnd ? (subs.data ?? []).filter((s) => s.plan === plan) : [];
  const renews = sub.some((s) => s.status === "active");
  return {
    plan,
    videos: { used: usage.videos, limit: own?.custom_videos ?? PLANS[plan].videos },
    screenshots: { used: usage.screenshots, limit: own?.custom_screenshots ?? PLANS[plan].screenshots },
    pack: { videos: usage.pack_videos, screenshots: usage.pack_screenshots },
    periodEnd: periodEnd?.toISOString() ?? null,
    resetsAt: periodEnd && periodEnd <= windowEnd && !renews ? null : windowEnd.toISOString(),
    renews,
    paymentProblem: !renews && sub.some((s) => s.status === "attention"),
    logoUrl: profile.data?.logo_url ?? null,
    windowStart: windowStart.toISOString(),
  };
}
