import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAccountSummary } from "@/lib/account";
import { cardCurrency } from "@/lib/paystack";

export const dynamic = "force-dynamic";

/** The signed-in user's plan and usage, for client components. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ user: null, cardCurrency: cardCurrency() });

  const account = await getAccountSummary(createAdminClient(), user.id).catch((err) => {
    console.error("account summary failed", err);
    return null;
  });
  return NextResponse.json({ user: { id: user.id, email: user.email }, account, cardCurrency: cardCurrency() });
}
