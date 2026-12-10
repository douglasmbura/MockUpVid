import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { captureDevices } from "@/lib/firecrawl";
import { normalizePublicUrl } from "@/lib/url";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";
import { AUTH_ENABLED } from "@/lib/features";
import { consumeGuestCapture, guestLimitMessage, visitorHash } from "@/lib/guest";

export const runtime = "nodejs";
export const maxDuration = 60;

type Credit = { refund: () => Promise<void>; usage: Record<string, unknown> };

/**
 * Captures device screenshots for a URL.
 * Sign-in on: requires a user and uses one monthly plan credit. Sign-in off: guest daily limits.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");

  let credit: Credit;

  if (AUTH_ENABLED) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError(401, "Sign in to capture a website.", { code: "auth_required" });

    const admin = createAdminClient();
    const account = await getAccountSummary(admin, user.id);
    const { data, error } = await admin.rpc("consume_capture", {
      p_user_id: user.id,
      p_url: url,
      p_limit: account.limit,
    });
    if (error) {
      console.error("consume_capture failed", error);
      return jsonError(500, "Could not check your usage. Please try again.");
    }
    const result = data as { allowed: boolean; used: number; event_id: number | null };
    if (!result.allowed) {
      return jsonError(402, "You've used all captures on your plan this month.", {
        code: "limit_reached",
        plan: account.plan,
        limit: account.limit,
      });
    }
    credit = {
      refund: async () => {
        if (result.event_id) await admin.from("usage_events").delete().eq("id", result.event_id);
      },
      usage: { used: result.used, limit: account.limit, plan: account.plan },
    };
  } else {
    const guest = await consumeGuestCapture(visitorHash(request), url);
    if (!guest.allowed) return jsonError(429, guestLimitMessage(guest.reason), { code: "guest_limit" });
    credit = { refund: guest.refund, usage: { guest: true } };
  }

  // A failed capture shouldn't count against any limit.
  try {
    const result = await captureDevices(url);
    if (!Object.keys(result.screenshots).length) {
      await credit.refund();
      return jsonError(502, "We couldn't load that website. Check the URL and try again.");
    }
    return NextResponse.json({ success: true, url, ...result, usage: credit.usage });
  } catch (err) {
    console.error("capture failed", err);
    await credit.refund();
    return jsonError(500, "Capture failed. Please try again.");
  }
}
