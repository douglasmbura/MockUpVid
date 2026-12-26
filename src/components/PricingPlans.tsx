"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAccount } from "@/hooks/use-account";
import { AUTH_ENABLED } from "@/lib/features";
import { PACK, PLAN_ORDER, PLAN_RANK, PLANS, PRICES, formatPrice, type Cycle, type PayMethod, type PlanId, type Product } from "@/lib/plans";

const SALES_EMAIL = process.env.NEXT_PUBLIC_SALES_EMAIL;

/** Two choices side by side, as radio buttons. */
function Switch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; text: string; note?: string }>; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-border/70 bg-background/40 p-1">
      {options.map((o) => (
        <label
          key={o.id}
          className={cn(
            "relative cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring sm:px-4",
            value === o.id ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <input type="radio" name={label} checked={value === o.id} onChange={() => onChange(o.id)} className="absolute inset-0 cursor-pointer opacity-0" />
          {o.text}
          {o.note && <span className={cn("ml-1.5 text-xs", value === o.id ? "" : "text-primary")}>{o.note}</span>}
        </label>
      ))}
    </div>
  );
}

function Features({ items }: { items: string[] }) {
  return (
    <ul className="space-y-3">
      {items.map((feature) => (
        <li key={feature} className="flex gap-2 text-sm text-muted-foreground">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span>{feature}</span>
        </li>
      ))}
    </ul>
  );
}

/** Plans, the Launch pack and the way to pay. Checkout itself happens on Paystack's page. */
export function PricingPlans({ compact }: { compact?: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const { user, account, loading, cardCurrency } = useAccount();
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [method, setMethod] = useState<PayMethod>("card");
  const [pending, setPending] = useState<Product | null>(null);
  const currentPlan: PlanId = account?.plan ?? "free";
  const currency = method === "mpesa" ? "KES" : cardCurrency;

  const buy = async (product: Product) => {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent("/pricing")}`);
      return;
    }
    setPending(product);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product, cycle, method }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "We couldn't open the payment page. Please try again.");
      window.location.assign(data.url);
    } catch (err) {
      setPending(null);
      toast({ title: "Payment not started", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    }
  };

  const button = (id: PlanId): { text: string; onClick?: () => void; href?: string } => {
    if (id === "enterprise") {
      if (user && currentPlan === "enterprise") return { text: "Current plan" };
      return SALES_EMAIL ? { text: "Contact sales", href: `mailto:${SALES_EMAIL}?subject=${encodeURIComponent("MockupVid Enterprise")}` } : { text: "Coming soon" };
    }
    if (!AUTH_ENABLED) return id === "free" ? { text: "Use it free", onClick: () => router.push("/") } : { text: "Coming soon" };
    if (loading) return { text: "Loading..." };
    if (id === "free") {
      if (!user) return { text: "Get started free", onClick: () => router.push("/login?next=%2F") };
      return { text: currentPlan === "free" ? "Current plan" : "Included in your plan" };
    }
    const name = PLANS[id].name;
    if (PLAN_RANK[currentPlan] > PLAN_RANK[id]) return { text: "Included in your plan" };
    if (currentPlan === id) {
      if (account?.renews || !account?.periodEnd) return { text: "Current plan" };
      return { text: cycle === "yearly" ? "Add another year" : "Add another month", onClick: () => void buy(id) };
    }
    return { text: `Get ${name}`, onClick: () => void buy(id) };
  };

  const packPrice = formatPrice(PRICES.pack.monthly[currency], currency);
  const packDisabled = !AUTH_ENABLED || loading || pending !== null;

  return (
    <div className={cn(!compact && "mx-auto max-w-6xl")}>
      <div className="mb-8 flex flex-wrap items-center justify-center gap-3">
        <Switch
          label="Billing period"
          value={cycle}
          onChange={setCycle}
          options={[
            { id: "monthly", text: "Monthly" },
            { id: "yearly", text: "Yearly", note: "2 months free" },
          ]}
        />
        <Switch
          label="Pay with"
          value={method}
          onChange={setMethod}
          options={[
            { id: "card", text: "Card" },
            { id: "mpesa", text: "M-PESA" },
          ]}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_ORDER.map((id) => {
          const plan = PLANS[id];
          const price = id === "standard" || id === "premium" ? PRICES[id][cycle][currency] : 0;
          const { text, onClick, href } = button(id);
          return (
            <div
              key={id}
              className={cn(
                "relative flex flex-col rounded-2xl border p-6 text-left",
                plan.popular ? "border-primary bg-primary/10 shadow-[0_0_0_1px_hsl(var(--primary))]" : "border-border/70 bg-background/30",
              )}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-4 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">Most popular</span>
              )}
              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-1 min-h-10 text-sm text-muted-foreground">{plan.description}</p>
              <div className="mt-5">
                <span className={cn("font-bold tracking-tight", currency === "KES" ? "text-3xl" : "text-4xl")}>{id === "enterprise" ? "Custom" : formatPrice(price, currency)}</span>
                {price > 0 && <span className="ml-1 text-sm text-muted-foreground">/{cycle === "yearly" ? "year" : "month"}</span>}
              </div>
              <p className="mb-5 mt-1 min-h-5 text-xs text-muted-foreground">
                {price > 0 && (method === "mpesa" ? `Pays for one ${cycle === "yearly" ? "year" : "month"}. Doesn't renew.` : "Renews by itself. Cancel anytime.")}
              </p>
              <div className="mb-6 border-t border-border/60 pt-4">
                <Features items={plan.features} />
              </div>
              {href ? (
                <Button asChild className="mt-auto w-full" variant="outline">
                  <a href={href}>{text}</a>
                </Button>
              ) : (
                <Button className="mt-auto w-full" variant={plan.popular ? "default" : "outline"} disabled={!onClick || pending !== null} onClick={onClick}>
                  {pending === id ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Opening the payment page" /> : text}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 grid items-center gap-6 rounded-2xl border border-border/70 bg-background/30 p-6 text-left md:grid-cols-[1.1fr_1.4fr_auto]">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <Rocket className="h-5 w-5 text-primary" aria-hidden /> {PACK.name}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{PACK.description}</p>
        </div>
        <Features items={PACK.features} />
        <div className="md:text-right">
          <p>
            <span className="text-3xl font-bold tracking-tight">{packPrice}</span> <span className="text-sm text-muted-foreground">once</span>
          </p>
          <Button className="mt-3 w-full md:w-auto" variant="outline" disabled={packDisabled} onClick={() => void buy("pack")}>
            {pending === "pack" ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Opening the payment page" /> : AUTH_ENABLED ? "Buy the pack" : "Coming soon"}
          </Button>
        </div>
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        A 60-second video counts as two. One website screenshot covers phone, tablet, laptop and desktop.
        {PLAN_RANK[currentPlan] === 1 && " Moving to Premium starts a new period today, and Standard stops renewing."}
      </p>
    </div>
  );
}
