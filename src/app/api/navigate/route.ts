import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { capturePages, crawlPages } from "@/lib/firecrawl";
import { isBlockedUrl, isSameSite, normalizePublicUrl } from "@/lib/url";
import { jsonError } from "@/lib/api-errors";
import { getAccountSummary } from "@/lib/account";
import { canNavigate } from "@/lib/plans";
import { AUTH_ENABLED } from "@/lib/features";
import { guestRecentlyCaptured, visitorHash } from "@/lib/guest";

export const runtime = "nodejs";
export const maxDuration = 90;

/**
 * Crawls a few pages of a site for the walkthrough view. Only allowed for a URL the caller
 * captured in the last 15 minutes, so it is covered by that capture's credit.
 * With `device` ("mobile" or "tablet") and `pages`, captures those pages in that device's layout instead of crawling.
 * Sign-in on: paid plans and Launch packs only. Sign-in off: available to guests.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");
  const maxPages = Math.min(Math.max(Number(body?.maxPages) || 5, 1), 5);

  const device = body?.device === "mobile" || body?.device === "tablet" ? body.device : null;
  let devicePages: string[] = [];
  if (device) {
    const requested: unknown[] = Array.isArray(body?.pages) ? body.pages.slice(0, 5) : [];
    devicePages = requested.map(normalizePublicUrl).filter((p): p is string => !!p && isSameSite(p, url) && !isBlockedUrl(p));
    if (!devicePages.length) return jsonError(400, "No pages to capture.");
  }

  if (AUTH_ENABLED) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError(401, "Sign in to capture a website.", { code: "auth_required" });

    const admin = createAdminClient();
    const { data: event } = await admin
      .from("usage_events")
      .select("source")
      .eq("user_id", user.id)
      .eq("kind", "screenshot")
      .eq("url", url)
      .gte("created_at", new Date(Date.now() - 15 * 60 * 1000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!event) return jsonError(403, "Capture this website first.");
    if (event.source !== "pack" && !canNavigate((await getAccountSummary(admin, user.id)).plan)) {
      return jsonError(402, "Screenshots of more pages come with the Launch pack, Standard and Premium.", { code: "upgrade_required" });
    }
  } else if (!(await guestRecentlyCaptured(visitorHash(request), url))) {
    return jsonError(403, "Capture this website first.");
  }

  try {
    const pages = device ? await capturePages(devicePages, device) : await crawlPages(url, maxPages);
    return NextResponse.json({ success: true, pages });
  } catch (err) {
    console.error("navigate failed", err);
    return jsonError(502, err instanceof Error ? err.message : "Navigation failed");
  }
}
