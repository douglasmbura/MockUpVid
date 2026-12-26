import type { Metadata } from "next";
import { PricingPlans } from "@/components/PricingPlans";
import { AUTH_ENABLED } from "@/lib/features";
import { PACK, PLANS, PRICES } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Pricing",
  description: `Start free. Get a ${PACK.name} for $${PRICES.pack.monthly.USD}, or make up to ${PLANS.standard.videos} website videos a month from $${PRICES.standard.monthly.USD}. Pay by card or M-PESA.`,
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="py-8">
      <div className="text-center mb-12">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">Simple pricing</h1>
        <p className="text-muted-foreground max-w-xl mx-auto">
          {AUTH_ENABLED
            ? "Start free. Pay once for a launch, or monthly if you make videos often. Payments by card or M-PESA are handled securely by Paystack."
            : "MockupVid is free to use right now, with no sign-up. Paid plans with higher limits are coming soon."}
        </p>
      </div>
      <PricingPlans />
    </div>
  );
}
