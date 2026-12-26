import { describe, expect, it } from "vitest";
import { addMonths, entitlementFrom, type PaidPeriod } from "./entitlement";

const at = (s: string) => new Date(`${s}T12:00:00Z`);
const period = (product: "standard" | "premium", from: string, to: string, renews = true): PaidPeriod => ({
  product,
  renews,
  period_start: at(from).toISOString(),
  period_end: at(to).toISOString(),
});

describe("addMonths", () => {
  it("stays inside short months", () => {
    expect(addMonths(at("2027-01-31"), 1)).toEqual(at("2027-02-28"));
    expect(addMonths(at("2027-01-31"), 2)).toEqual(at("2027-03-31"));
    expect(addMonths(at("2026-12-15"), 12)).toEqual(at("2027-12-15"));
  });
});

describe("entitlementFrom", () => {
  it("is Free, by calendar month, without payments", () => {
    const e = entitlementFrom([], "free", at("2026-12-26"));
    expect(e).toMatchObject({ plan: "free", periodEnd: null });
    expect(e.windowStart.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("counts a yearly plan's allowance month by month from the day it was paid", () => {
    const e = entitlementFrom([period("standard", "2026-12-26", "2027-12-26")], "free", at("2027-03-01"));
    expect(e).toMatchObject({ plan: "standard", windowStart: at("2027-02-26"), windowEnd: at("2027-03-26"), periodEnd: at("2027-12-26") });
  });

  it("picks the better of two plans, and falls back when it ends", () => {
    const both = [period("standard", "2026-12-01", "2027-12-01"), period("premium", "2026-12-10", "2027-01-10", false)];
    expect(entitlementFrom(both, "free", at("2026-12-20")).plan).toBe("premium");
    expect(entitlementFrom(both, "free", at("2027-01-11")).plan).toBe("standard");
  });

  it("gives renewing plans a few days for a late charge, without a new allowance", () => {
    const e = entitlementFrom([period("premium", "2026-12-01", "2027-01-01")], "free", at("2027-01-03"));
    expect(e).toMatchObject({ plan: "premium", windowStart: at("2026-12-01") });
    expect(entitlementFrom([period("premium", "2026-12-01", "2027-01-01")], "free", at("2027-01-05")).plan).toBe("free");
    expect(entitlementFrom([period("premium", "2026-12-01", "2027-01-01", false)], "free", at("2027-01-02")).plan).toBe("free");
  });

  it("doesn't start a period paid for ahead, but shows when the plan really ends", () => {
    const ahead = [period("standard", "2026-12-01", "2027-01-01", false), period("standard", "2027-01-01", "2027-02-01", false)];
    expect(entitlementFrom(ahead, "free", at("2026-12-20"))).toMatchObject({ windowStart: at("2026-12-01"), periodEnd: at("2027-02-01") });
  });

  it("uses a plan given by hand when it is better", () => {
    const e = entitlementFrom([period("standard", "2026-12-01", "2027-01-01")], "enterprise", at("2026-12-20"));
    expect(e).toMatchObject({ plan: "enterprise", periodEnd: null });
  });
});
