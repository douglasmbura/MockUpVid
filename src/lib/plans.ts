export type PlanId = "free" | "starter" | "premium";

export type Plan = {
  id: PlanId;
  name: string;
  price: number;
  cadence: string;
  description: string;
  /** Captures allowed per calendar month (UTC). */
  monthlyCaptures: number;
  features: string[];
  popular?: boolean;
};

/** Fair-use ceiling for "unlimited" so a leaked account can't drain capture credits. */
export const UNLIMITED_FAIR_USE = 1000;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    cadence: "forever",
    description: "Try the core capture workflow.",
    monthlyCaptures: 3,
    features: ["3 captures each month", "Mobile, tablet, laptop and desktop mockups", "PNG exports", "Home page only"],
  },
  starter: {
    id: "starter",
    name: "Starter",
    price: 9,
    cadence: "/month",
    description: "Everything you need for regular walkthroughs.",
    monthlyCaptures: 30,
    features: ["30 captures each month", "Multi-page walkthroughs (up to 5 pages)", "Bulk ZIP export of every page", "Animated videos (coming soon)"],
    popular: true,
  },
  premium: {
    id: "premium",
    name: "Premium",
    price: 29,
    cadence: "/month",
    description: "Ship polished product visuals without limits.",
    monthlyCaptures: UNLIMITED_FAIR_USE,
    features: ["Unlimited captures (fair use)", "Everything in Starter", "1080p videos + music (coming soon)"],
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "starter", "premium"];

/** Paddle price IDs per paid plan. Defaults are the existing sandbox prices. */
export const PADDLE_PRICE_IDS: Record<Exclude<PlanId, "free">, string> = {
  starter: process.env.NEXT_PUBLIC_PADDLE_PRICE_STARTER || "pri_01m4h3p7wf9p61v2rdrs1g8hxt",
  premium: process.env.NEXT_PUBLIC_PADDLE_PRICE_PREMIUM || "pri_01m4h3n22hfatt3s6gnb1f0exf",
};

export function planForPriceId(priceId: string | null | undefined): PlanId | null {
  if (!priceId) return null;
  for (const [plan, id] of Object.entries(PADDLE_PRICE_IDS)) {
    if (id === priceId) return plan as PlanId;
  }
  return null;
}

/** Subscription statuses that should keep paid access switched on. */
const ACTIVE_STATUSES = new Set(["active", "trialing", "past_due"]);

export function isActiveStatus(status: string | null | undefined): boolean {
  return !!status && ACTIVE_STATUSES.has(status);
}

/** Multi-page walkthroughs (site crawl) are a paid feature. */
export function canNavigate(plan: PlanId): boolean {
  return plan !== "free";
}

export function isUnlimited(plan: PlanId): boolean {
  return PLANS[plan].monthlyCaptures >= UNLIMITED_FAIR_USE;
}
