import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PRICES, productName, type Currency, type Cycle, type PaidPlanId } from "@/lib/plans";

const API = "https://api.paystack.co";
const TOLERANCE_SECONDS = 300;

export const paystackReady = () => !!process.env.PAYSTACK_SECRET_KEY;
/** USD needs international payments switched on in Paystack. KES works on every Kenyan account. */
export const cardCurrency = (): Currency => (process.env.PAYSTACK_CARD_CURRENCY === "KES" ? "KES" : "USD");

const hmac = (key: string, body: string) => createHmac("sha512", key).update(body).digest("hex");

function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Verifies a Paystack webhook. Paystack signs with a webhook secret (`Paystack-Signature: t=...,v1=<key id>:<hmac>`),
 * and, for accounts that still use one, also with the secret key (`x-paystack-signature`). Either is accepted.
 * https://paystack.com/docs/payments/webhooks/
 */
export function verifyPaystackSignature(
  rawBody: string,
  headers: Pick<Headers, "get">,
  keys: { webhookSecret?: string; secretKey?: string },
  now = Date.now(),
): boolean {
  const header = headers.get("paystack-signature");
  if (header && keys.webhookSecret) {
    const parts = header.split(",").map((p) => p.trim());
    const t = parts.find((p) => p.startsWith("t="))?.slice(2);
    if (t && Math.abs(now / 1000 - Number(t)) <= TOLERANCE_SECONDS) {
      const expected = hmac(keys.webhookSecret, `${t}.${rawBody}`);
      if (parts.some((p) => p.startsWith("v1=") && sameHex(p.slice(p.lastIndexOf(":") + 1), expected))) return true;
    }
  }
  const legacy = headers.get("x-paystack-signature");
  return !!legacy && !!keys.secretKey && sameHex(legacy, hmac(keys.secretKey, rawBody));
}

export async function paystack<T>(path: string, body?: unknown): Promise<T> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  const res = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || !json.status) throw new Error(`Paystack ${path.split("?")[0]} failed (${res.status}): ${json.message ?? "no message"}`);
  return json.data as T;
}

const INTERVAL: Record<Cycle, string> = { monthly: "monthly", yearly: "annually" };
const planName = (plan: PaidPlanId, cycle: Cycle) => `MockupVid ${productName(plan)} (${cycle})`;

/** Which of our plans a Paystack plan is. Plans are recognised by the name we gave them, so old prices keep working. */
export function planFromName(name: string | undefined): { plan: PaidPlanId; cycle: Cycle } | null {
  for (const plan of ["standard", "premium"] as const) {
    for (const cycle of ["monthly", "yearly"] as const) if (name === planName(plan, cycle)) return { plan, cycle };
  }
  return null;
}

type PaystackPlan = { name: string; plan_code: string; amount: number; interval: string; currency: string };

/** The Paystack plan to subscribe to, created on first use so nobody has to set plans up by hand. */
export async function ensurePlan(plan: PaidPlanId, cycle: Cycle, currency: Currency): Promise<string> {
  const amount = PRICES[plan][cycle][currency] * 100;
  const interval = INTERVAL[cycle];
  const name = planName(plan, cycle);
  const existing = await paystack<PaystackPlan[]>(`/plan?perPage=100&interval=${interval}&amount=${amount}`);
  const match = existing.find((p) => p.name === name && p.amount === amount && p.interval === interval && p.currency === currency);
  return (match ?? (await paystack<PaystackPlan>("/plan", { name, amount, interval, currency }))).plan_code;
}

/** Stops a subscription from charging again. The paid time stays. */
export async function stopSubscription(code: string): Promise<void> {
  const sub = await paystack<{ status: string; email_token: string }>(`/subscription/${encodeURIComponent(code)}`);
  if (sub.status !== "active" && sub.status !== "attention") return;
  await paystack("/subscription/disable", { code, token: sub.email_token });
}
