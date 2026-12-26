import { PLAN_RANK, type Cycle, type PaidPlanId, type PlanId } from "@/lib/plans";

const DAY = 86_400_000;
/** A renewal charge can arrive late or need a second try, so card plans stay on a little longer. */
export const RENEWAL_GRACE_MS = 3 * DAY;

export type PaidPeriod = { product: PaidPlanId; renews: boolean; period_start: string; period_end: string };

export type Entitlement = {
  plan: PlanId;
  /** The monthly allowance counts usage from here... */
  windowStart: Date;
  /** ...until here. */
  windowEnd: Date;
  /** End of the paid time, including periods already paid for ahead; null when nothing was paid. */
  periodEnd: Date | null;
};

/** Adds calendar months in UTC, staying inside the month: 31 January plus one month is 28 February. */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

export const periodEndFor = (start: Date, cycle: Cycle) => addMonths(start, cycle === "yearly" ? 12 : 1);

/**
 * The best plan a user has right now, from the periods they paid for and any plan given by hand.
 * Allowances run month by month from the day they paid, not by calendar month.
 */
export function entitlementFrom(periods: PaidPeriod[], manualPlan: PlanId, now = new Date()): Entitlement {
  const t = now.getTime();
  const current = periods
    .filter((p) => Date.parse(p.period_start) <= t && t < Date.parse(p.period_end) + (p.renews ? RENEWAL_GRACE_MS : 0))
    // Best plan first; within a plan, the period that started last.
    .sort((a, b) => PLAN_RANK[b.product] - PLAN_RANK[a.product] || Date.parse(b.period_start) - Date.parse(a.period_start))[0];

  if (!current || PLAN_RANK[manualPlan] > PLAN_RANK[current.product]) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { plan: manualPlan, windowStart: start, windowEnd: addMonths(start, 1), periodEnd: null };
  }

  const start = new Date(current.period_start);
  const end = new Date(current.period_end);
  // During the grace days no new allowance starts.
  const at = Math.min(t, end.getTime() - 1);
  let n = 0;
  while (addMonths(start, n + 1).getTime() <= at) n += 1;
  const paidUntil = Math.max(...periods.filter((p) => p.product === current.product).map((p) => Date.parse(p.period_end)));
  return { plan: current.product, windowStart: addMonths(start, n), windowEnd: addMonths(start, n + 1), periodEnd: new Date(paidUntil) };
}
