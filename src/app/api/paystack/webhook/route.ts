import { NextResponse } from "next/server";
import { verifyPaystackSignature } from "@/lib/paystack";
import { handlePaystackEvent, type PaystackEvent } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Paystack webhook. Set https://<your-domain>/api/paystack/webhook as the webhook URL in Paystack. */
export async function POST(request: Request) {
  const keys = { webhookSecret: process.env.PAYSTACK_WEBHOOK_SECRET, secretKey: process.env.PAYSTACK_SECRET_KEY };
  if (!keys.webhookSecret && !keys.secretKey) {
    console.error("PAYSTACK_SECRET_KEY is not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const rawBody = await request.text();
  if (!verifyPaystackSignature(rawBody, request.headers, keys)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: PaystackEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await handlePaystackEvent(createAdminClient(), { event: event.event, data: event.data ?? {} });
    if (!result.handled) console.warn(`Paystack ${event.event} not applied: ${result.reason}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(`Paystack ${event.event} failed`, err);
    // Anything but 200 makes Paystack send the event again.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
