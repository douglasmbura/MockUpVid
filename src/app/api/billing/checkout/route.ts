import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";
import { CHECKOUT_PREFIX } from "@/lib/billing";
import { AUTH_ENABLED } from "@/lib/features";
import { cardCurrency, ensurePlan, paystack, paystackReady } from "@/lib/paystack";
import { PACK, PLANS, PLAN_RANK, PRICES, isProduct } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Starts a Paystack payment and returns the page to send the customer to. */
export async function POST(request: Request) {
  if (!AUTH_ENABLED) return jsonError(403, "Paid plans aren't on sale yet.");
  const body = await request.json().catch(() => ({}));
  const product = body?.product;
  if (!isProduct(product)) return jsonError(400, "Pick one of the listed plans.");
  const cycle = body?.cycle === "yearly" ? "yearly" : "monthly";
  const mpesa = body?.method === "mpesa";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return jsonError(401, "Sign in to choose a plan.", { code: "auth_required" });
  if (!paystackReady()) return jsonError(503, "Payments aren't set up yet. Please try again later.");

  try {
    const admin = createAdminClient();
    const account = await getAccountSummary(admin, user.id);
    if (product !== "pack") {
      if (PLAN_RANK[account.plan] > PLAN_RANK[product]) return jsonError(409, `You already have ${PLANS[account.plan].name}, which includes everything in ${PLANS[product].name}.`);
      if (account.plan === product && account.renews) return jsonError(409, `Your ${PLANS[product].name} plan already renews by itself.`);
    }

    const currency = mpesa ? "KES" : cardCurrency();
    const amount = PRICES[product][cycle][currency] * 100;
    // M-PESA can't be charged again by Paystack, so it pays for one month or year at a time.
    const renews = product !== "pack" && !mpesa;
    const plan = renews ? await ensurePlan(product, cycle, currency) : undefined;
    const reference = `${CHECKOUT_PREFIX}${randomUUID()}`;
    const email = user.email.toLowerCase();

    const { error } = await admin.from("payments").insert({
      reference,
      user_id: user.id,
      email,
      product,
      cycle: product === "pack" ? null : cycle,
      renews,
      amount,
      currency,
      ...(product === "pack" ? { pack_videos: PACK.videos, pack_screenshots: PACK.screenshots } : {}),
    });
    if (error) throw new Error(error.message);

    const { authorization_url } = await paystack<{ authorization_url: string }>("/transaction/initialize", {
      reference,
      email,
      amount: String(amount),
      currency,
      channels: [mpesa ? "mobile_money" : "card"],
      // Back to the address they came from, where they are signed in.
      callback_url: new URL("/api/billing/callback", request.url).toString(),
      ...(plan ? { plan } : {}),
    });
    return NextResponse.json({ success: true, url: authorization_url });
  } catch (err) {
    console.error("checkout failed", err);
    return jsonError(502, "We couldn't open the payment page. Please try again, or pick the other way to pay.");
  }
}
