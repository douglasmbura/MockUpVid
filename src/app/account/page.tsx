import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { getAccountSummary } from "@/lib/account";
import { PLANS, isUnlimited } from "@/lib/plans";
import { AUTH_ENABLED } from "@/lib/features";

export const metadata: Metadata = { title: "Account", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ upgraded?: string; billing?: string }>;
}) {
  if (!AUTH_ENABLED) redirect("/");
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/account");

  const account = await getAccountSummary(supabase, user.id);
  const { data: subs } = await supabase
    .from("subscriptions")
    .select("id, plan, status, current_period_end, scheduled_change")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });
  const plan = PLANS[account.plan];
  const sub = subs?.[0];
  const pct = isUnlimited(account.plan) ? 0 : Math.min(100, Math.round((account.used / account.limit) * 100));

  return (
    <div className="max-w-2xl mx-auto py-8 space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Your account</h1>

      {params.upgraded && account.plan === "free" && (
        <p className="glass rounded-xl p-4 text-sm text-primary" role="status">
          Payment received. Your plan activates within a minute; refresh this page if it hasn&apos;t updated.
        </p>
      )}
      {params.billing === "error" && (
        <p className="glass rounded-xl p-4 text-sm text-destructive" role="alert">
          We couldn&apos;t open the billing portal. Please try again shortly.
        </p>
      )}

      <section className="glass rounded-2xl p-6 space-y-2">
        <p className="text-sm text-muted-foreground">Signed in as</p>
        <p className="font-medium">{user.email}</p>
      </section>

      <section className="glass rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Current plan</p>
            <p className="text-2xl font-semibold">{plan.name}</p>
          </div>
          {account.plan === "free" ? (
            <Button asChild>
              <Link href="/pricing">Upgrade</Link>
            </Button>
          ) : (
            <form action="/api/billing/portal" method="post">
              <Button type="submit" variant="outline">Manage billing</Button>
            </form>
          )}
        </div>
        {sub && (
          <p className="text-sm text-muted-foreground">
            Status: {sub.status}
            {sub.current_period_end && ` · renews ${new Date(sub.current_period_end).toLocaleDateString("en-US", { dateStyle: "medium" })}`}
            {sub.scheduled_change ? " · change scheduled" : ""}
          </p>
        )}
        <div>
          <div className="flex justify-between text-sm mb-2">
            <span>Captures this month</span>
            <span className="text-muted-foreground">
              {account.used} / {isUnlimited(account.plan) ? "unlimited" : account.limit}
            </span>
          </div>
          {!isUnlimited(account.plan) && (
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      </section>

      <form action="/auth/signout" method="post">
        <Button type="submit" variant="ghost" className="text-muted-foreground">Sign out</Button>
      </form>
    </div>
  );
}
