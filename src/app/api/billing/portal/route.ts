import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { paddleApi } from "@/lib/paddle";

export const runtime = "nodejs";

/** Opens Paddle's customer portal (update card, cancel, invoices) for the signed-in user. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/account", request.url), { status: 303 });

  const [{ data: profile }, { data: subs }] = await Promise.all([
    supabase.from("profiles").select("paddle_customer_id").eq("id", user.id).maybeSingle(),
    supabase.from("subscriptions").select("id").eq("user_id", user.id),
  ]);
  if (!profile?.paddle_customer_id) {
    return NextResponse.redirect(new URL("/pricing", request.url), { status: 303 });
  }

  try {
    const res = await paddleApi<{ data: { urls: { general: { overview: string } } } }>(
      `/customers/${profile.paddle_customer_id}/portal-sessions`,
      { method: "POST", body: JSON.stringify({ subscription_ids: (subs ?? []).map((s) => s.id) }) },
    );
    return NextResponse.redirect(res.data.urls.general.overview, { status: 303 });
  } catch (err) {
    console.error("portal session failed", err);
    return NextResponse.redirect(new URL("/account?billing=error", request.url), { status: 303 });
  }
}
