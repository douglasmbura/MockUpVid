"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import type { Paddle } from "@paddle/paddle-js";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useAccount } from "@/hooks/use-account";
import { AUTH_ENABLED } from "@/lib/features";
import { PADDLE_PRICE_IDS, PLAN_ORDER, PLANS, type PlanId } from "@/lib/plans";

const PADDLE_TOKEN = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
const PADDLE_ENV = process.env.NEXT_PUBLIC_PADDLE_ENV === "production" ? "production" : "sandbox";
const PLAN_RANK: Record<PlanId, number> = { free: 0, starter: 1, premium: 2 };

type PricingPlansProps = {
  /** Where to send the user back to after signing in. */
  returnTo?: string;
  compact?: boolean;
};

export function PricingPlans({ returnTo = "/pricing", compact }: PricingPlansProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { user, account, loading, refresh } = useAccount();
  const paddleRef = useRef<Paddle | undefined>(undefined);
  const [pending, setPending] = useState<PlanId | null>(null);
  const currentPlan: PlanId = account?.plan ?? "free";

  useEffect(() => {
    if (!PADDLE_TOKEN) return;
    let cancelled = false;
    import("@paddle/paddle-js")
      .then(({ initializePaddle }) =>
        initializePaddle({
          token: PADDLE_TOKEN,
          environment: PADDLE_ENV,
          eventCallback: (event) => {
            if (event.name === "checkout.completed") {
              toast({ title: "Payment received", description: "Activating your plan..." });
              // The webhook activates the plan; poll briefly so the UI updates.
              let tries = 0;
              const timer = setInterval(async () => {
                tries += 1;
                await refresh();
                if (tries >= 10) clearInterval(timer);
              }, 2000);
              setTimeout(() => router.push("/account?upgraded=1"), 2500);
            }
          },
        }),
      )
      .then((paddle) => {
        if (!cancelled && paddle) paddleRef.current = paddle;
      })
      .catch((error) => console.error("Failed to initialize Paddle:", error));
    return () => {
      cancelled = true;
    };
  }, [refresh, router, toast]);

  const choose = async (plan: PlanId) => {
    if (!AUTH_ENABLED) {
      // Sign-in is switched off: everything is free for now and paid plans aren't on sale.
      if (plan === "free") router.push("/");
      return;
    }
    if (plan === "free") {
      router.push(user ? "/" : `/login?next=${encodeURIComponent("/")}`);
      return;
    }
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(returnTo)}`);
      return;
    }
    if (PLAN_RANK[currentPlan] > 0) {
      // Plan changes and cancellations go through Paddle's customer portal.
      const form = document.createElement("form");
      form.method = "POST";
      form.action = "/api/billing/portal";
      document.body.appendChild(form);
      form.submit();
      return;
    }
    if (!PADDLE_TOKEN) {
      toast({ title: "Checkout unavailable", description: "Payments aren't set up yet. Please try again later.", variant: "destructive" });
      return;
    }
    const paddle = paddleRef.current;
    if (!paddle) {
      toast({ title: "Checkout is loading", description: "Please try again in a moment." });
      return;
    }
    setPending(plan);
    paddle.Checkout.open({
      items: [{ priceId: PADDLE_PRICE_IDS[plan], quantity: 1 }],
      customer: user.email ? { email: user.email } : undefined,
      customData: { user_id: user.id },
      settings: { displayMode: "overlay", theme: "dark", variant: "one-page" },
    });
    setPending(null);
  };

  const label = (plan: PlanId) => {
    if (!AUTH_ENABLED) return plan === "free" ? "Use it free" : "Coming soon";
    if (loading) return "Loading...";
    if (plan === currentPlan && user) return "Current plan";
    if (plan === "free") return user ? "Start capturing" : "Get started free";
    if (!user) return `Sign in to get ${PLANS[plan].name}`;
    if (PLAN_RANK[currentPlan] > 0) return PLAN_RANK[plan] > PLAN_RANK[currentPlan] ? "Upgrade in billing portal" : "Change in billing portal";
    return `Upgrade to ${PLANS[plan].name}`;
  };

  return (
    <div className={cn("grid gap-4 sm:grid-cols-3", compact ? "" : "max-w-5xl mx-auto")}>
      {PLAN_ORDER.map((id) => {
        const plan = PLANS[id];
        const isCurrent = !!user && id === currentPlan;
        return (
          <div
            key={id}
            className={cn(
              "relative flex flex-col rounded-2xl border p-6 text-left",
              plan.popular ? "border-primary bg-primary/10 shadow-[0_0_0_1px_hsl(var(--primary))]" : "border-border/70 bg-background/30",
            )}
          >
            {plan.popular && (
              <span className="absolute -top-3 left-4 rounded-full bg-primary px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-primary-foreground">
                Most popular
              </span>
            )}
            <h3 className="font-semibold text-lg">{plan.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
            <div className="my-5 flex items-baseline gap-1">
              <span className="text-4xl font-bold tracking-tight">${plan.price}</span>
              <span className="text-sm text-muted-foreground">{plan.cadence}</span>
            </div>
            <ul className="mb-6 space-y-3 border-t border-border/60 pt-4">
              {plan.features.map((feature) => (
                <li key={feature} className="flex gap-2 text-sm text-muted-foreground">
                  <Check className="h-4 w-4 shrink-0 text-primary mt-0.5" aria-hidden />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Button
              className="mt-auto w-full"
              variant={plan.popular ? "default" : "outline"}
              disabled={AUTH_ENABLED ? loading || isCurrent || pending !== null : id !== "free"}
              onClick={() => choose(id)}
            >
              {pending === id ? <Loader2 className="h-4 w-4 animate-spin" /> : label(id)}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
