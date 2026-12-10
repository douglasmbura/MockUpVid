import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { crawlPages } from "@/lib/firecrawl";
import { normalizePublicUrl } from "@/lib/url";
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
 * Sign-in on: paid plans only. Sign-in off: available to guests.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");
  const maxPages = Math.min(Math.max(Number(body?.maxPages) || 5, 1), 5);

  if (AUTH_ENABLED) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError(401, "Sign in to capture a website.", { code: "auth_required" });

    const account = await getAccountSummary(supabase, user.id);
    if (!canNavigate(account.plan)) {
      return jsonError(402, "Multi-page walkthroughs are available on Starter and Premium.", { code: "upgrade_required" });
    }

    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from("usage_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("url", url)
      .gte("created_at", since);
    if (!count) return jsonError(403, "Capture this website first.");
  } else if (!(await guestRecentlyCaptured(visitorHash(request), url))) {
    return jsonError(403, "Capture this website first.");
  }

  try {
    const pages = await crawlPages(url, maxPages);
    return NextResponse.json({ success: true, pages });
  } catch (err) {
    console.error("navigate failed", err);
    return jsonError(502, err instanceof Error ? err.message : "Navigation failed");
  }
}
