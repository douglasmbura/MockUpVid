import type { Metadata } from "next";
import { PricingPlans } from "@/components/PricingPlans";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Start free with 3 website mockup captures a month. Upgrade to Starter ($9/mo) or Premium ($29/mo) for more captures and walkthroughs.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="py-8">
      <div className="text-center mb-12">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">Simple pricing</h1>
        <p className="text-muted-foreground max-w-xl mx-auto">
          Start free. Upgrade when you need more captures. Cancel anytime; billing and sales tax are handled securely by Paddle.
        </p>
      </div>
      <PricingPlans />
    </div>
  );
}
