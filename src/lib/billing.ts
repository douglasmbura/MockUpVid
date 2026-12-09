import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";
import { isActiveStatus, planForPriceId, type PlanId } from "@/lib/plans";

type Admin = SupabaseClient<Database>;

export type PaddleEvent = {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: {
    id: string;
    status?: string;
    customer_id?: string | null;
    custom_data?: { user_id?: string } | null;
    items?: Array<{ price?: { id?: string } | null }>;
    current_billing_period?: { ends_at?: string } | null;
    scheduled_change?: Json | null;
  };
};

const PLAN_RANK: Record<PlanId, number> = { free: 0, starter: 1, premium: 2 };

/** Finds which of our users a Paddle event belongs to. */
async function resolveUserId(admin: Admin, event: PaddleEvent): Promise<string | null> {
  const fromCustomData = event.data.custom_data?.user_id;
  if (fromCustomData) return fromCustomData;

  const customerId = event.data.customer_id;
  if (customerId) {
    const { data } = await admin.from("profiles").select("id").eq("paddle_customer_id", customerId).maybeSingle();
    if (data) return data.id;
    const { data: sub } = await admin.from("subscriptions").select("user_id").eq("paddle_customer_id", customerId).limit(1).maybeSingle();
    if (sub) return sub.user_id;
  }
  return null;
}

/** Sets profiles.plan to the best plan among the user's active subscriptions. */
export async function syncProfilePlan(admin: Admin, userId: string): Promise<PlanId> {
  const { data: subs } = await admin.from("subscriptions").select("plan, status").eq("user_id", userId);
  let plan: PlanId = "free";
  for (const sub of subs ?? []) {
    if (isActiveStatus(sub.status) && PLAN_RANK[sub.plan] > PLAN_RANK[plan]) plan = sub.plan;
  }
  await admin.from("profiles").update({ plan, updated_at: new Date().toISOString() }).eq("id", userId);
  return plan;
}

export type HandleResult = { handled: boolean; reason?: string; plan?: PlanId };

/** Applies a verified Paddle webhook event to the database. Safe to receive twice or out of order. */
export async function handlePaddleEvent(admin: Admin, event: PaddleEvent): Promise<HandleResult> {
  const isSubscription = event.event_type.startsWith("subscription.");
  const isTransaction = event.event_type === "transaction.completed";
  if (!isSubscription && !isTransaction) return { handled: false, reason: "ignored event type" };

  const userId = await resolveUserId(admin, event);
  if (!userId) return { handled: false, reason: "no matching user" };

  // Remember the Paddle customer so later events and the billing portal can find this user.
  if (event.data.customer_id) {
    await admin
      .from("profiles")
      .update({ paddle_customer_id: event.data.customer_id })
      .eq("id", userId)
      .is("paddle_customer_id", null);
  }

  if (isTransaction) return { handled: true };

  const priceId = event.data.items?.[0]?.price?.id ?? null;
  const plan = planForPriceId(priceId);
  if (!plan || plan === "free") return { handled: false, reason: `unknown price ${priceId}` };

  const { data: existing } = await admin
    .from("subscriptions")
    .select("last_event_at")
    .eq("id", event.data.id)
    .maybeSingle();
  if (existing && new Date(existing.last_event_at) > new Date(event.occurred_at)) {
    return { handled: true, reason: "stale event", plan: await syncProfilePlan(admin, userId) };
  }

  const { error } = await admin.from("subscriptions").upsert({
    id: event.data.id,
    user_id: userId,
    paddle_customer_id: event.data.customer_id ?? null,
    status: event.data.status ?? "active",
    plan,
    price_id: priceId,
    current_period_end: event.data.current_billing_period?.ends_at ?? null,
    scheduled_change: event.data.scheduled_change ?? null,
    last_event_at: event.occurred_at,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Failed to save subscription: ${error.message}`);

  return { handled: true, plan: await syncProfilePlan(admin, userId) };
}
