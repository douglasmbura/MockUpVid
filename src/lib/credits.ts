import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";
import { AUTH_ENABLED } from "@/lib/features";
import { claimGuestUsage, consumeGuestCapture, guestLimitMessage, guestRecentlyCaptured, visitorHash } from "@/lib/guest";
import type { VideoLength } from "@/lib/plan";
import { FREE_LENGTH, PLANS, hasPremiumExtras, isPremiumStyle, videoUnits } from "@/lib/plans";
import type { VideoStyle } from "@/lib/videos";

export type Credit = {
  userId: string | null;
  visitor: string;
  /** Put the MockupVid mark on the result. */
  watermark: boolean;
  /** Priority rendering and the user's own logo. */
  premium: boolean;
  logoUrl: string | null;
  eventId: number | null;
  refund: () => Promise<void>;
};
type Charge = Promise<{ credit: Credit } | { response: NextResponse }>;
type Kind = "video" | "screenshot" | "analysis";

/** How a guest's analysis is recorded until screenshots or a video use it. */
const analysisKey = (url: string) => `analyze:${url}`;
/** How long an analysis covers script rewrites and, for guests, the first screenshots or video. */
const ANALYSIS_MINUTES = 6 * 60;
/** Reading a website costs us money but isn't something people buy, so it only has a daily ceiling. */
const ANALYSES_PER_DAY = { free: 10, paid: 60 };

async function currentUser() {
  const supabase = await createClient();
  return (await supabase.auth.getUser()).data.user;
}

/** Charges a guest one capture from the daily limits; `claim` names an earlier analysis to use up first. */
async function chargeGuest(request: Request, url: string, claim: string | null, watermark: boolean): Charge {
  const visitor = visitorHash(request);
  const guest = (claim && (await claimGuestUsage(visitor, claim, url, ANALYSIS_MINUTES))) || (await consumeGuestCapture(visitor, url));
  if (!guest.allowed) return { response: jsonError(429, guestLimitMessage(guest.reason), { code: "guest_limit" }) };
  return { credit: { userId: null, visitor, watermark, premium: false, logoUrl: null, eventId: null, refund: guest.refund } };
}

const signInFirst = () => ({ response: jsonError(401, "Sign in to continue.", { code: "auth_required" }) });
const upgrade = (message: string, code = "limit_reached") => ({ response: jsonError(402, message, { code }) });

async function chargeUser(
  request: Request,
  user: { id: string },
  url: string,
  kind: Kind,
  units: number,
  limitMessage: string,
  { packOnly = false, account }: { packOnly?: boolean; account: Awaited<ReturnType<typeof getAccountSummary>> },
): Charge {
  const admin = createAdminClient();
  const free = account.plan === "free";
  const daily = kind === "analysis";
  const { data, error } = await admin.rpc("consume_usage", {
    p_user_id: user.id,
    p_kind: kind,
    p_url: url,
    p_units: units,
    p_since: daily ? new Date(Date.now() - 86_400_000).toISOString() : account.windowStart,
    p_limit: daily ? ANALYSES_PER_DAY[free ? "free" : "paid"] : kind === "video" ? account.videos.limit : account.screenshots.limit,
    // Someone on Free who bought a pack wants results without the mark, so the pack goes first.
    p_sources: daily ? ["plan"] : packOnly ? ["pack"] : free ? ["pack", "plan"] : ["plan", "pack"],
  });
  if (error) {
    console.error("consume_usage failed", error);
    return { response: jsonError(500, "Could not check your usage. Please try again.") };
  }
  const result = data as { allowed: boolean; source: "plan" | "pack" | null; event_id: number | null };
  if (!result.allowed) return daily ? { response: jsonError(429, limitMessage) } : upgrade(limitMessage);
  const premium = hasPremiumExtras(account.plan);
  return {
    credit: {
      userId: user.id,
      visitor: visitorHash(request),
      watermark: free && result.source === "plan",
      premium,
      logoUrl: premium ? account.logoUrl : null,
      eventId: result.event_id,
      refund: async () => {
        if (result.event_id) await admin.from("usage_events").delete().eq("id", result.event_id);
      },
    },
  };
}

/** Allows studying a website, if there is anything left to make from it. */
export async function chargeAnalysis(request: Request, url: string): Charge {
  if (!AUTH_ENABLED) return chargeGuest(request, analysisKey(url), null, false);
  const user = await currentUser();
  if (!user) return signInFirst();
  const account = await getAccountSummary(createAdminClient(), user.id);
  const left = [account.videos, account.screenshots].some((u) => u.used < u.limit) || account.pack.videos > 0 || account.pack.screenshots > 0;
  if (!left) return upgrade("You've used all your videos and screenshots this month.");
  return chargeUser(request, user, url, "analysis", 1, "You've analyzed a lot of websites today. Please try again tomorrow.", { account });
}

/** Charges one website screenshot (all four devices). */
export async function chargeScreenshots(request: Request, url: string): Charge {
  if (!AUTH_ENABLED) return chargeGuest(request, url, analysisKey(url), false);
  const user = await currentUser();
  if (!user) return signInFirst();
  const account = await getAccountSummary(createAdminClient(), user.id);
  return chargeUser(request, user, url, "screenshot", 1, `You've used all ${account.screenshots.limit} website screenshots for this month.`, { account });
}

/** Charges a video and checks that the plan includes its length and style. */
export async function chargeVideo(request: Request, url: string, video: { lengthSec: VideoLength; style: VideoStyle }): Charge {
  if (!AUTH_ENABLED) return chargeGuest(request, url, analysisKey(url), true);
  const user = await currentUser();
  if (!user) return signInFirst();
  const account = await getAccountSummary(createAdminClient(), user.id);
  if (isPremiumStyle(video.style) && !hasPremiumExtras(account.plan)) return upgrade("3-D video styles are part of Premium.", "upgrade_required");

  const units = videoUnits(video.lengthSec);
  const packOnly = account.plan === "free" && video.lengthSec !== FREE_LENGTH;
  if (packOnly && !account.pack.videos) return upgrade(`${video.lengthSec}-second videos come with the Launch pack, Standard and Premium.`, "upgrade_required");
  const left = Math.max(account.pack.videos, packOnly ? 0 : account.videos.limit - account.videos.used);
  const message =
    units > 1 && left > 0
      ? "A 60-second video counts as 2, and you have 1 left. Pick a shorter video, or get more."
      : `You've used all your videos for this month${account.plan === "free" ? " on the Free plan" : ` on ${PLANS[account.plan].name}`}.`;
  return chargeUser(request, user, url, "video", units, message, { packOnly, account });
}

/** True if the caller analyzed or captured this website in the last few hours. */
export async function recentlyUsed(request: Request, url: string): Promise<boolean> {
  if (!AUTH_ENABLED) {
    const visitor = visitorHash(request);
    return (
      (await guestRecentlyCaptured(visitor, analysisKey(url), ANALYSIS_MINUTES)) || (await guestRecentlyCaptured(visitor, url, ANALYSIS_MINUTES))
    );
  }
  const user = await currentUser();
  if (!user) return false;
  const { count } = await createAdminClient()
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("url", url)
    .gte("created_at", new Date(Date.now() - ANALYSIS_MINUTES * 60_000).toISOString());
  return !!count;
}
