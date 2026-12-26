import { NextResponse } from "next/server";
import { paystack } from "@/lib/paystack";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Opens Paystack's page for the signed-in user's subscription, to change the card or cancel. */
export async function POST(request: Request) {
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url), { status: 303 });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return to("/login?next=/account");

  try {
    const { data: sub, error } = await createAdminClient()
      .from("paystack_subscriptions")
      .select("code")
      .eq("user_id", user.id)
      .in("status", ["active", "attention"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!sub) return to("/pricing");
    const { link } = await paystack<{ link: string }>(`/subscription/${encodeURIComponent(sub.code)}/manage/link`);
    return NextResponse.redirect(link, { status: 303 });
  } catch (err) {
    console.error("manage link failed", err);
    return to("/account?billing=error");
  }
}
