import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { LogoUploader } from "@/components/LogoUploader";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAccountSummary } from "@/lib/account";
import { PLANS, hasPremiumExtras } from "@/lib/plans";
import { AUTH_ENABLED } from "@/lib/features";

export const metadata: Metadata = { title: "Account", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

const PAYMENT_NOTES: Record<string, string> = {
  done: "Payment received. Thank you! Everything you bought is ready to use.",
  pending: "We're still confirming your payment. Refresh this page in a minute.",
  failed: "The payment didn't go through, and your plan hasn't changed. You can try again from the pricing page.",
};

function Meter({ label, used, limit, extra }: { label: string; used: number; limit: number; extra: number }) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {used} of {limit} used
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit}>
        <div className="h-full bg-primary" style={{ width: `${Math.min(100, limit ? (used / limit) * 100 : 100)}%` }} />
      </div>
      {extra > 0 && <p className="mt-2 text-sm text-muted-foreground">Plus {extra} from your Launch pack</p>}
    </div>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ payment?: string; billing?: string }> }) {
  if (!AUTH_ENABLED) redirect("/");
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/account");

  const account = await getAccountSummary(createAdminClient(), user.id);
  const note = PAYMENT_NOTES[params.payment ?? ""];
  const hasSubscription = account.renews || account.paymentProblem;

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Your account</h1>
        <p className="mt-1 text-muted-foreground">{user.email}</p>
      </div>

      {note && (
        <p className={`glass rounded-xl p-4 text-sm ${params.payment === "failed" ? "text-destructive" : "text-primary"}`} role="status">
          {note}
        </p>
      )}
      {params.billing === "error" && (
        <p className="glass rounded-xl p-4 text-sm text-destructive" role="alert">
          We couldn&apos;t open the billing page. Please try again shortly.
        </p>
      )}
      {account.paymentProblem && (
        <p className="glass rounded-xl p-4 text-sm text-destructive" role="alert">
          Your last renewal payment failed. Update your card to keep {PLANS[account.plan].name}.
        </p>
      )}

      <section className="glass space-y-6 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Current plan</p>
            <p className="text-2xl font-semibold">{PLANS[account.plan].name}</p>
            {account.periodEnd && (
              <p className="mt-1 text-sm text-muted-foreground">
                {account.renews ? "Renews" : "Ends"} on {day(account.periodEnd)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {hasSubscription && (
              <form action="/api/billing/portal" method="post">
                <Button type="submit" variant="outline">
                  Change card or cancel
                </Button>
              </form>
            )}
            {account.plan !== "enterprise" && (
              <Button asChild>
                <Link href="/pricing">{account.plan === "free" ? "See plans" : account.plan === "standard" || !account.renews ? "Upgrade or extend" : "Get more"}</Link>
              </Button>
            )}
          </div>
        </div>
        <Meter label="Videos" {...account.videos} extra={account.pack.videos} />
        <Meter label="Website screenshots" {...account.screenshots} extra={account.pack.screenshots} />
        {account.resetsAt && <p className="text-sm text-muted-foreground">Your monthly allowance starts again on {day(account.resetsAt)}.</p>}
      </section>

      {hasPremiumExtras(account.plan) && (
        <section className="glass space-y-4 rounded-2xl p-6">
          <div>
            <h2 className="font-semibold">Your logo on videos</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              It appears in the bottom corner, on a white background. PNG, JPG or WebP, up to 2 MB.
            </p>
          </div>
          <LogoUploader initialUrl={account.logoUrl} />
        </section>
      )}

      <form action="/auth/signout" method="post">
        <Button type="submit" variant="ghost" className="text-muted-foreground">
          Sign out
        </Button>
      </form>
    </div>
  );
}
