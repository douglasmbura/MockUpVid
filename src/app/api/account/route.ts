import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountSummary } from "@/lib/account";

export const dynamic = "force-dynamic";

/** The signed-in user's plan and usage, for client components. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ user: null });

  const account = await getAccountSummary(supabase, user.id);
  return NextResponse.json({ user: { id: user.id, email: user.email }, account });
}
