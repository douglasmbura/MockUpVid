import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyCharge, handlePaystackEvent, type PaystackCharge } from "./billing";
import { stopSubscription } from "./paystack";

vi.mock("./paystack", async (original) => ({ ...(await original<typeof import("./paystack")>()), stopSubscription: vi.fn(async () => undefined) }));

type Row = Record<string, unknown>;

/** Tiny in-memory stand-in for the Supabase query builder, enough for billing.ts. */
function fakeAdmin() {
  const tables: Record<string, Row[]> = { profiles: [{ id: "user-1", paystack_customer_code: null }], payments: [], paystack_subscriptions: [] };
  const keys: Record<string, string> = { profiles: "id", payments: "reference", paystack_subscriptions: "code" };
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let sort: { col: string; dir: number } | null = null;
    const run = () => {
      const rows = tables[table].filter((r) => filters.every((f) => f(r)));
      if (patch) rows.forEach((r) => Object.assign(r, patch));
      if (sort) rows.sort((a, b) => (String(a[sort!.col]) < String(b[sort!.col]) ? -1 : 1) * sort!.dir);
      return rows;
    };
    const builder = {
      select: () => builder,
      limit: () => builder,
      order: (col: string, { ascending }: { ascending: boolean }) => ((sort = { col, dir: ascending ? 1 : -1 }), builder),
      eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), builder),
      in: (col: string, vals: unknown[]) => (filters.push((r) => vals.includes(r[col])), builder),
      lt: (col: string, val: string) => (filters.push((r) => String(r[col]) < val), builder),
      update: (values: Row) => ((patch = values), builder),
      insert: async (row: Row) => {
        if (tables[table].some((r) => r[keys[table]] === row[keys[table]])) return { error: { code: "23505", message: "duplicate" } };
        tables[table].push({ created_at: new Date().toISOString(), ...row });
        return { error: null };
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => void) => resolve({ data: run(), error: null }),
    };
    return builder;
  };
  return { tables, client: { from } as never };
}

const customer = { email: "Buyer@Example.com", customer_code: "CUS_1" };
const checkout = (reference: string, product: string, extra: Row = {}): Row => ({
  reference,
  user_id: "user-1",
  email: "buyer@example.com",
  product,
  cycle: product === "pack" ? null : "monthly",
  renews: product !== "pack",
  amount: 1900,
  currency: "USD",
  status: "pending",
  period_end: null,
  paid_at: null,
  created_at: "2026-12-26T09:59:00.000Z",
  ...extra,
});
const charge = (reference: string, extra: Partial<PaystackCharge> = {}): PaystackCharge => ({
  status: "success",
  reference,
  amount: 1900,
  currency: "USD",
  paid_at: "2026-12-26T10:00:00.000Z",
  customer,
  ...extra,
});
const renewal = (reference: string, paid_at: string) => charge(reference, { paid_at, plan: { name: "MockupVid Standard (monthly)" } });
const subscribed = (code: string, plan: string, createdAt: string) => ({
  event: "subscription.create",
  data: { subscription_code: code, plan: { name: `MockupVid ${plan} (monthly)` }, customer, createdAt },
});

let db: ReturnType<typeof fakeAdmin>;
beforeEach(() => {
  db = fakeAdmin();
  vi.mocked(stopSubscription).mockClear();
});

describe("a payment from our checkout", () => {
  it("switches the plan on for a month, once, however often it is reported", async () => {
    db.tables.payments.push(checkout("mv-1", "standard"));
    await applyCharge(db.client, charge("mv-1"));
    await handlePaystackEvent(db.client, { event: "charge.success", data: charge("mv-1", { paid_at: "2026-12-27T10:00:00.000Z" }) as unknown as Row });
    expect(db.tables.payments).toHaveLength(1);
    expect(db.tables.payments[0]).toMatchObject({ status: "paid", period_start: "2026-12-26T10:00:00.000Z", period_end: "2027-01-26T10:00:00.000Z" });
    expect(db.tables.profiles[0].paystack_customer_code).toBe("CUS_1");
  });

  it("rejects a different amount or currency, and charges that didn't succeed", async () => {
    db.tables.payments.push(checkout("mv-1", "standard"), checkout("mv-2", "standard"), checkout("mv-3", "standard"));
    expect((await applyCharge(db.client, charge("mv-1", { amount: 100 }))).handled).toBe(false);
    expect((await applyCharge(db.client, charge("mv-2", { currency: "KES" }))).handled).toBe(false);
    expect((await applyCharge(db.client, charge("mv-3", { status: "abandoned" }))).handled).toBe(false);
    expect(db.tables.payments.map((p) => p.status)).toEqual(["mismatch", "mismatch", "pending"]);
  });

  it("adds a second prepaid month after the first", async () => {
    db.tables.payments.push(checkout("mv-1", "standard", { renews: false }), checkout("mv-2", "standard", { renews: false }));
    await applyCharge(db.client, charge("mv-1"));
    await applyCharge(db.client, charge("mv-2"));
    expect(db.tables.payments[1]).toMatchObject({ period_start: "2027-01-26T10:00:00.000Z", period_end: "2027-02-26T10:00:00.000Z" });
  });

  it("stops the old subscription on an upgrade, but never the new one", async () => {
    db.tables.payments.push(checkout("mv-1", "standard"));
    await applyCharge(db.client, charge("mv-1"));
    await handlePaystackEvent(db.client, subscribed("SUB_old", "Standard", "2026-12-26T10:00:05.000Z"));
    db.tables.payments.push(checkout("mv-2", "premium"));
    const upgrade = charge("mv-2", { paid_at: "2027-01-05T10:00:00.000Z" });
    await applyCharge(db.client, upgrade);
    await handlePaystackEvent(db.client, subscribed("SUB_new", "Premium", "2027-01-05T10:00:03.000Z"));
    await applyCharge(db.client, upgrade);
    // An old webhook that arrives again must not touch the new plan.
    await applyCharge(db.client, charge("mv-1"));
    expect(vi.mocked(stopSubscription).mock.calls).toEqual([["SUB_old"]]);
    expect(db.tables.paystack_subscriptions.map((s) => s.status)).toEqual(["non-renewing", "active"]);
  });

  it("tries again to stop the old subscription if Paystack was down", async () => {
    db.tables.payments.push(checkout("mv-2", "premium"));
    db.tables.paystack_subscriptions.push({ code: "SUB_old", user_id: "user-1", plan: "standard", status: "active", created_at: "2026-11-26T10:00:00.000Z" });
    vi.mocked(stopSubscription).mockRejectedValueOnce(new Error("down"));
    await expect(applyCharge(db.client, charge("mv-2"))).rejects.toThrow("down");
    expect(db.tables.payments[0].status).toBe("paid");
    await applyCharge(db.client, charge("mv-2"));
    expect(db.tables.paystack_subscriptions[0].status).toBe("non-renewing");
  });
});

describe("renewals", () => {
  beforeEach(async () => {
    db.tables.payments.push(checkout("mv-1", "standard"));
    await applyCharge(db.client, charge("mv-1"));
    await handlePaystackEvent(db.client, subscribed("SUB_1", "Standard", "2026-12-26T10:00:05.000Z"));
  });

  it("adds the next month once and keeps the subscription", async () => {
    const next = renewal("ps_renew", "2027-01-26T10:00:20.000Z");
    await applyCharge(db.client, next);
    await applyCharge(db.client, next);
    expect(db.tables.payments).toHaveLength(2);
    expect(db.tables.payments[1]).toMatchObject({ user_id: "user-1", product: "standard", renews: true, period_end: "2027-02-26T10:00:20.000Z" });
    expect(stopSubscription).not.toHaveBeenCalled();
  });

  it("notes a failed charge, and clears it when a later one works", async () => {
    await handlePaystackEvent(db.client, { event: "invoice.payment_failed", data: { subscription: { subscription_code: "SUB_1" } } });
    expect(db.tables.paystack_subscriptions[0].status).toBe("attention");
    await applyCharge(db.client, renewal("ps_retry", "2027-02-26T10:00:00.000Z"));
    expect(db.tables.paystack_subscriptions[0].status).toBe("active");
  });

  it("stays cancelled when subscription.create is sent again", async () => {
    await handlePaystackEvent(db.client, { event: "subscription.not_renew", data: { subscription_code: "SUB_1" } });
    await handlePaystackEvent(db.client, subscribed("SUB_1", "Standard", "2026-12-26T10:00:05.000Z"));
    expect(db.tables.paystack_subscriptions[0].status).toBe("non-renewing");
  });
});

describe("other events", () => {
  it("asks Paystack to resend a cancellation that arrives before the subscription", async () => {
    const plan = { name: "MockupVid Standard (monthly)" };
    await expect(handlePaystackEvent(db.client, { event: "subscription.disable", data: { subscription_code: "SUB_x", plan } })).rejects.toThrow();
  });

  it("ignores payments and subscriptions that aren't ours", async () => {
    expect((await applyCharge(db.client, charge("shop-1", { plan: {} }))).handled).toBe(false);
    expect((await handlePaystackEvent(db.client, { event: "subscription.disable", data: { subscription_code: "SUB_x", plan: { name: "Gym" } } })).handled).toBe(false);
    expect((await handlePaystackEvent(db.client, { event: "transfer.success", data: {} })).handled).toBe(false);
    expect(db.tables.payments).toHaveLength(0);
  });

  it("takes access away on a full refund only", async () => {
    db.tables.payments.push(checkout("mv-1", "pack"));
    await applyCharge(db.client, charge("mv-1"));
    await handlePaystackEvent(db.client, { event: "refund.processed", data: { transaction_reference: "mv-1", amount: "500" } });
    expect(db.tables.payments[0].status).toBe("paid");
    await handlePaystackEvent(db.client, { event: "refund.processed", data: { transaction_reference: "mv-1", amount: "1900" } });
    expect(db.tables.payments[0].status).toBe("refunded");
    await applyCharge(db.client, charge("mv-1"));
    expect(db.tables.payments[0].status).toBe("refunded");
  });
});
