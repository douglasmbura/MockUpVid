import { NextResponse } from "next/server";
import { CHECKOUT_PREFIX, applyCharge, type PaystackCharge } from "@/lib/billing";
import { paystack } from "@/lib/paystack";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Paystack sends the customer back here. The payment is checked with Paystack, so the plan is on by the
 * time they see their account; the webhook does the same for customers who close the page.
 */
export async function GET(request: Request) {
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  const to = (payment: string) => NextResponse.redirect(new URL(`/account?payment=${payment}`, request.url), { status: 303 });
  if (!reference.startsWith(CHECKOUT_PREFIX)) return to("failed");
  try {
    const charge = await paystack<PaystackCharge>(`/transaction/verify/${encodeURIComponent(reference)}`);
    if (charge.status === "failed" || charge.status === "abandoned") return to("failed");
    return to((await applyCharge(createAdminClient(), charge)).handled ? "done" : "pending");
  } catch (err) {
    console.error("payment check failed", reference, err);
    return to("pending");
  }
}
