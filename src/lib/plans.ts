import type { VideoLength } from "@/lib/plan";
import { VIDEO_STYLES, type VideoStyle } from "@/lib/videos";

export type PlanId = "free" | "standard" | "premium" | "enterprise";
export type PaidPlanId = "standard" | "premium";
/** What can be bought at checkout: a plan, or the one-time Launch pack. */
export type Product = "pack" | PaidPlanId;
export type Cycle = "monthly" | "yearly";
/** Cards renew by themselves. M-PESA can't, so it buys a month or a year at a time. */
export type PayMethod = "card" | "mpesa";
export type Currency = "USD" | "KES";

export type Plan = {
  id: PlanId;
  name: string;
  description: string;
  /** Allowance per month. A 60-second video counts as two. Enterprise defaults can be changed per customer. */
  videos: number;
  screenshots: number;
  features: string[];
  popular?: boolean;
};

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    description: "See what your website looks like as a video.",
    videos: 1,
    screenshots: 10,
    features: ["1 video a month (15 seconds)", "10 website screenshots a month", "MockupVid mark on everything"],
  },
  standard: {
    id: "standard",
    name: "Standard",
    description: "For a business that posts every week.",
    videos: 30,
    screenshots: 150,
    features: ["30 videos a month", "150 website screenshots a month", "No MockupVid mark", "15, 30 and 60 second videos", "Screenshots of up to 5 pages per site"],
    popular: true,
  },
  premium: {
    id: "premium",
    name: "Premium",
    description: "For agencies and teams with many sites.",
    videos: 100,
    screenshots: 500,
    features: ["100 videos a month", "500 website screenshots a month", "Everything in Standard", "3-D video styles", "Your own logo on videos", "Priority rendering"],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    description: "A plan shaped around your organization.",
    videos: 100,
    screenshots: 500,
    features: ["Custom video and screenshot limits", "Everything in Premium", "Team access", "Dedicated support"],
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "standard", "premium", "enterprise"];

export const PACK = {
  name: "Launch pack",
  description: "One great video for a launch, without a subscription.",
  videos: 3,
  screenshots: 20,
  features: ["3 videos and 20 website screenshots", "No MockupVid mark", "15, 30 and 60 second videos", "Screenshots of up to 5 pages per site", "Never expires"],
};

/** Whole dollars and shillings. Yearly is ten months' price. KES is set by hand, at about 130 to the dollar. */
export const PRICES: Record<Product, Record<Cycle, Record<Currency, number>>> = {
  // The pack is bought once, so both cycles are the same.
  pack: { monthly: { USD: 9, KES: 1200 }, yearly: { USD: 9, KES: 1200 } },
  standard: { monthly: { USD: 19, KES: 2500 }, yearly: { USD: 190, KES: 25000 } },
  premium: { monthly: { USD: 39, KES: 5100 }, yearly: { USD: 390, KES: 51000 } },
};

export const productName = (product: Product) => (product === "pack" ? PACK.name : PLANS[product].name);
export const formatPrice = (amount: number, currency: Currency) => `${currency === "USD" ? "$" : "KES "}${amount.toLocaleString("en-US")}`;

export const isProduct = (v: unknown): v is Product => v === "pack" || v === "standard" || v === "premium";

export const PLAN_RANK: Record<PlanId, number> = { free: 0, standard: 1, premium: 2, enterprise: 3 };

/** Multi-page walkthroughs, 3-D video styles, own logo and priority, by plan. */
export const canNavigate = (plan: PlanId) => plan !== "free";
export const hasPremiumExtras = (plan: PlanId) => PLAN_RANK[plan] >= PLAN_RANK.premium;
export const isPremiumStyle = (style: VideoStyle) => VIDEO_STYLES.some((s) => s.id === style && s.group === "3d");

/** The only length on the Free plan. */
export const FREE_LENGTH: VideoLength = 15;
export const videoUnits = (lengthSec: VideoLength) => (lengthSec === 60 ? 2 : 1);

export type AccountSummary = {
  plan: PlanId;
  videos: { used: number; limit: number };
  screenshots: { used: number; limit: number };
  /** What is left of the user's Launch packs. */
  pack: { videos: number; screenshots: number };
  /** When the paid period ends; null on Free and for plans set up by hand. */
  periodEnd: string | null;
  /** When the monthly allowance starts again; null when the plan ends before that. */
  resetsAt: string | null;
  /** A card subscription that will charge again. */
  renews: boolean;
  /** The last renewal charge failed. */
  paymentProblem: boolean;
  logoUrl: string | null;
};
