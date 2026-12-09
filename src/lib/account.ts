import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { PLANS, type PlanId } from "@/lib/plans";

export type AccountSummary = {
  plan: PlanId;
  used: number;
  limit: number;
  paddleCustomerId: string | null;
};

export function startOfMonthUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Reads the user's plan and this month's capture count. Works with either a user-scoped or admin client. */
export async function getAccountSummary(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<AccountSummary> {
  const [{ data: profile }, { count }] = await Promise.all([
    supabase.from("profiles").select("plan, paddle_customer_id").eq("id", userId).maybeSingle(),
    supabase
      .from("usage_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("kind", "capture")
      .gte("created_at", startOfMonthUtc().toISOString()),
  ]);

  const plan = (profile?.plan ?? "free") as PlanId;
  return {
    plan,
    used: count ?? 0,
    limit: PLANS[plan].monthlyCaptures,
    paddleCustomerId: profile?.paddle_customer_id ?? null,
  };
}
