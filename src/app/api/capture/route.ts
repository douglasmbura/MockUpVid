import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { captureDevices } from "@/lib/firecrawl";
import { normalizePublicUrl } from "@/lib/url";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Captures device screenshots for a URL. Requires sign-in and uses one monthly capture credit. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError(401, "Sign in to capture a website.", { code: "auth_required" });

  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");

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
  const credit = data as { allowed: boolean; used: number; event_id: number | null };
  if (!credit.allowed) {
    return jsonError(402, "You've used all captures on your plan this month.", {
      code: "limit_reached",
      plan: account.plan,
      limit: account.limit,
    });
  }

  // A failed capture shouldn't count against the user's monthly limit.
  const refund = async () => {
    if (credit.event_id) await admin.from("usage_events").delete().eq("id", credit.event_id);
  };

  try {
    const result = await captureDevices(url);
    if (!Object.keys(result.screenshots).length) {
      await refund();
      return jsonError(502, "We couldn't load that website. Check the URL and try again.");
    }
    return NextResponse.json({
      success: true,
      url,
      ...result,
      usage: { used: credit.used, limit: account.limit, plan: account.plan },
    });
  } catch (err) {
    console.error("capture failed", err);
    await refund();
    return jsonError(500, "Capture failed. Please try again.");
  }
}
