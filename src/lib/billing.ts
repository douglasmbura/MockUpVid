import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { periodEndFor } from "@/lib/entitlement";
import type { Cycle, PaidPlanId } from "@/lib/plans";
import { planFromName, stopSubscription } from "@/lib/paystack";

type Admin = SupabaseClient<Database>;
type Payment = Database["public"]["Tables"]["payments"]["Row"];
type PlanInfo = { name?: string } | string | null;
type Customer = { email?: string; customer_code?: string } | null;

/** A charge, as sent by the webhook (`plan` is an object) or by the verify API (`plan_object`). */
export type PaystackCharge = {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string | null;
  plan?: PlanInfo;
  plan_object?: PlanInfo;
  customer?: Customer;
};

export type PaystackEvent = { event: string; data: Record<string, unknown> };
export type HandleResult = { handled: boolean; reason?: string };

const UNIQUE_VIOLATION = "23505";
/** References from our own checkout start with this; Paystack makes up its own for renewals. */
export const CHECKOUT_PREFIX = "mv-";

function check(error: { message: string } | null, what: string) {
  if (error) throw new Error(`${what}: ${error.message}`);
}

/** Finds the user behind a Paystack customer: by the customer code we saved, or the email they paid with. */
async function userOf(admin: Admin, customer: Customer | undefined): Promise<string | null> {
  if (customer?.customer_code) {
    const { data, error } = await admin.from("profiles").select("id").eq("paystack_customer_code", customer.customer_code).limit(1).maybeSingle();
    check(error, "Could not look up the customer");
    if (data) return data.id;
  }
  if (!customer?.email) return null;
  const { data, error } = await admin
    .from("payments")
    .select("user_id")
    .eq("email", customer.email.toLowerCase())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  check(error, "Could not look up the payment");
  return data?.user_id ?? null;
}

/** The next period starts when the paid time runs out, or right away if it already has. */
async function nextPeriod(admin: Admin, userId: string, plan: PaidPlanId, cycle: Cycle, paidAt: Date) {
  const { data, error } = await admin
    .from("payments")
    .select("period_end")
    .eq("user_id", userId)
    .eq("product", plan)
    .eq("status", "paid")
    .order("period_end", { ascending: false })
    .limit(1)
    .maybeSingle();
  check(error, "Could not read paid periods");
  const end = data?.period_end ? new Date(data.period_end) : null;
  const start = end && end > paidAt ? end : paidAt;
  return { period_start: start.toISOString(), period_end: periodEndFor(start, cycle).toISOString() };
}

/** After buying a plan, any subscription from before must not charge again. Safe to repeat. */
async function stopOlderSubscriptions(admin: Admin, userId: string, paidAt: Date) {
  const { data, error } = await admin
    .from("paystack_subscriptions")
    .select("code")
    .eq("user_id", userId)
    .in("status", ["active", "attention"])
    // The new plan's own subscription is created around the moment of payment.
    .lt("created_at", new Date(paidAt.getTime() - 60_000).toISOString());
  check(error, "Could not read subscriptions");
  for (const { code } of data ?? []) {
    await stopSubscription(code);
    const res = await admin.from("paystack_subscriptions").update({ status: "non-renewing", updated_at: new Date().toISOString() }).eq("code", code);
    check(res.error, "Could not update the subscription");
  }
}

/** A payment started at our checkout. */
async function applyCheckout(admin: Admin, payment: Payment, charge: PaystackCharge): Promise<HandleResult> {
  if (!payment.user_id) return { handled: false, reason: "the user was deleted" };
  let paidAt = payment.paid_at ? new Date(payment.paid_at) : null;

  if (payment.status === "pending") {
    if (Number(charge.amount) !== Number(payment.amount) || charge.currency !== payment.currency) {
      await admin.from("payments").update({ status: "mismatch" }).eq("reference", payment.reference).eq("status", "pending");
      return { handled: false, reason: `paid ${charge.amount} ${charge.currency}, expected ${payment.amount} ${payment.currency}` };
    }
    paidAt = new Date(charge.paid_at ?? Date.now());
    if (charge.customer?.customer_code) {
      const res = await admin.from("profiles").update({ paystack_customer_code: charge.customer.customer_code }).eq("id", payment.user_id);
      check(res.error, "Could not save the customer");
    }
    const period = payment.product === "pack" ? {} : await nextPeriod(admin, payment.user_id, payment.product, payment.cycle ?? "monthly", paidAt);
    // The browser's return and the webhook can both get here; only one of them finds the row still pending.
    const res = await admin
      .from("payments")
      .update({ status: "paid", paid_at: paidAt.toISOString(), ...period })
      .eq("reference", payment.reference)
      .eq("status", "pending");
    check(res.error, "Could not save the payment");
  } else if (payment.status !== "paid") {
    return { handled: true, reason: `payment is ${payment.status}` };
  }

  // Also on repeats: if stopping the old plan failed the first time, Paystack's retry gets another go.
  if (payment.product !== "pack" && paidAt) await stopOlderSubscriptions(admin, payment.user_id, paidAt);
  return { handled: true };
}

/** A subscription that charged the customer again. */
async function applyRenewal(admin: Admin, charge: PaystackCharge): Promise<HandleResult> {
  const info = [charge.plan, charge.plan_object].find((p): p is { name?: string } => !!p && typeof p === "object" && "name" in p);
  const known = planFromName(info?.name);
  if (!known) return { handled: false, reason: "not one of our payments" };
  const userId = await userOf(admin, charge.customer);
  if (!userId) return { handled: false, reason: "no matching user" };

  const paidAt = new Date(charge.paid_at ?? Date.now());
  const { error } = await admin.from("payments").insert({
    reference: charge.reference,
    user_id: userId,
    email: charge.customer?.email?.toLowerCase() ?? "",
    product: known.plan,
    cycle: known.cycle,
    renews: true,
    amount: charge.amount,
    currency: charge.currency,
    status: "paid",
    paid_at: paidAt.toISOString(),
    ...(await nextPeriod(admin, userId, known.plan, known.cycle, paidAt)),
  });
  if (error?.code === UNIQUE_VIOLATION) return { handled: true, reason: "already applied" };
  check(error, "Could not save the renewal");
  // A card that failed last time works again.
  const res = await admin
    .from("paystack_subscriptions")
    .update({ status: "active", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("plan", known.plan)
    .eq("status", "attention");
  check(res.error, "Could not update the subscription");
  return { handled: true };
}

/** Applies a successful charge. Called by the webhook and when the customer returns from Paystack; safe to repeat. */
export async function applyCharge(admin: Admin, charge: PaystackCharge): Promise<HandleResult> {
  if (charge.status !== "success") return { handled: false, reason: `charge is ${charge.status}` };
  const { data: payment, error } = await admin.from("payments").select("*").eq("reference", charge.reference).maybeSingle();
  check(error, "Could not read the payment");
  if (!payment) return applyRenewal(admin, charge);
  // A renewal we already saved: it must not stop the subscription it came from.
  if (!payment.reference.startsWith(CHECKOUT_PREFIX)) return { handled: true, reason: "already applied" };
  return applyCheckout(admin, payment, charge);
}

async function setSubscriptionStatus(admin: Admin, code: string | undefined, status: string, plan?: unknown): Promise<HandleResult> {
  if (!code) return { handled: false, reason: "no subscription code" };
  const { data, error } = await admin.from("paystack_subscriptions").update({ status, updated_at: new Date().toISOString() }).eq("code", code).select("code");
  check(error, "Could not update the subscription");
  if (data?.length) return { handled: true };
  // Ours, but it arrived before subscription.create: fail, so that Paystack sends it again later.
  if (planFromName((plan as { name?: string } | undefined)?.name)) throw new Error(`Subscription ${code} isn't known yet`);
  return { handled: false, reason: "not one of our subscriptions" };
}

async function saveSubscription(admin: Admin, data: Record<string, unknown>): Promise<HandleResult> {
  const code = data.subscription_code as string | undefined;
  const known = planFromName((data.plan as { name?: string } | undefined)?.name);
  if (!code || !known) return { handled: false, reason: "not one of our plans" };
  const userId = await userOf(admin, data.customer as Customer);
  if (!userId) return { handled: false, reason: "no matching user" };
  const created = new Date((data.createdAt ?? data.created_at ?? Date.now()) as string | number);
  const { error } = await admin
    .from("paystack_subscriptions")
    .insert({ code, user_id: userId, plan: known.plan, cycle: known.cycle, status: "active", created_at: created.toISOString() });
  // A repeat must not switch a cancelled subscription back on.
  if (error?.code === UNIQUE_VIOLATION) return { handled: true, reason: "already saved" };
  check(error, "Could not save the subscription");
  return { handled: true };
}

/** A full refund takes the plan or the pack away. A partial one changes nothing. */
async function applyRefund(admin: Admin, data: Record<string, unknown>): Promise<HandleResult> {
  const reference = (data.transaction_reference ?? (data.transaction as { reference?: string } | undefined)?.reference) as string | undefined;
  if (!reference) return { handled: false, reason: "no transaction reference" };
  const { data: payment, error } = await admin.from("payments").select("amount").eq("reference", reference).maybeSingle();
  check(error, "Could not read the payment");
  if (!payment) return { handled: false, reason: "not one of our payments" };
  if (Number(data.amount) < Number(payment.amount)) return { handled: true, reason: "partial refund" };
  const res = await admin.from("payments").update({ status: "refunded" }).eq("reference", reference);
  check(res.error, "Could not save the refund");
  return { handled: true };
}

/** Applies a verified Paystack webhook. Throws when Paystack should send it again. */
export async function handlePaystackEvent(admin: Admin, { event, data }: PaystackEvent): Promise<HandleResult> {
  const code = data.subscription_code as string | undefined;
  switch (event) {
    case "charge.success":
      return applyCharge(admin, data as unknown as PaystackCharge);
    case "subscription.create":
      return saveSubscription(admin, data);
    case "subscription.not_renew":
      return setSubscriptionStatus(admin, code, "non-renewing", data.plan);
    case "subscription.disable":
      return setSubscriptionStatus(admin, code, data.status === "complete" || data.status === "completed" ? "completed" : "cancelled", data.plan);
    case "invoice.payment_failed":
      return setSubscriptionStatus(admin, (data.subscription as { subscription_code?: string } | undefined)?.subscription_code, "attention");
    case "refund.processed":
      return applyRefund(admin, data);
    default:
      return { handled: false, reason: "ignored event type" };
  }
}
