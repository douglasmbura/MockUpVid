import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";
import { AUTH_ENABLED } from "@/lib/features";
import { consumeGuestCapture, guestLimitMessage, visitorHash } from "@/lib/guest";
import type { PlanId } from "@/lib/plans";

export type Credit = {
  userId: string | null;
  visitor: string;
  plan: PlanId | "guest";
  refund: () => Promise<void>;
  usage: Record<string, unknown>;
};

/**
 * Charges one capture credit for `url`: the user's monthly plan when sign-in is on,
 * otherwise the guest daily limits. Returns a ready error response when not allowed.
 */
export async function chargeCapture(request: Request, url: string): Promise<{ credit: Credit } | { response: NextResponse }> {
  const visitor = visitorHash(request);

  if (!AUTH_ENABLED) {
    const guest = await consumeGuestCapture(visitor, url);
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
