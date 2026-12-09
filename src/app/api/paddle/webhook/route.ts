import { NextResponse } from "next/server";
import { verifyPaddleSignature } from "@/lib/paddle";
import { handlePaddleEvent, type PaddleEvent } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Paddle Billing webhook. Point a Paddle notification destination at
 * https://<your-domain>/api/paddle/webhook with subscription.* and transaction.completed events.
 */
export async function POST(request: Request) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("PADDLE_WEBHOOK_SECRET is not configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const rawBody = await request.text();
  if (!verifyPaddleSignature(rawBody, request.headers.get("paddle-signature"), secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: PaddleEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const result = await handlePaddleEvent(createAdminClient(), event);
    if (!result.handled) console.warn(`Paddle ${event.event_type} ${event.event_id} not applied: ${result.reason}`);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error(`Paddle ${event.event_type} ${event.event_id} failed`, err);
    // 500 makes Paddle retry the delivery.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
