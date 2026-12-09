import { describe, expect, it } from "vitest";
import { handlePaddleEvent, type PaddleEvent } from "./billing";
import { PADDLE_PRICE_IDS } from "./plans";

/** Tiny in-memory stand-in for the Supabase query builder, enough for billing.ts. */
function fakeAdmin() {
  const tables: Record<string, Record<string, unknown>[]> = {
    profiles: [{ id: "user-1", plan: "free", paddle_customer_id: null }],
    subscriptions: [],
  };
  const from = (table: string) => {
    const filters: Array<(r: Record<string, unknown>) => boolean> = [];
    let op: { kind: "select" } | { kind: "update"; values: Record<string, unknown> } = { kind: "select" };
    const rows = () => tables[table].filter((r) => filters.every((f) => f(r)));
    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), builder),
      is: (col: string, val: unknown) => (filters.push((r) => (r[col] ?? null) === val), builder),
      limit: () => builder,
      update: (values: Record<string, unknown>) => ((op = { kind: "update", values }), builder),
      upsert: async (row: Record<string, unknown>) => {
        const i = tables[table].findIndex((r) => r.id === row.id);
        if (i >= 0) tables[table][i] = { ...tables[table][i], ...row };
        else tables[table].push(row);
        return { error: null };
      },
      maybeSingle: async () => ({ data: rows()[0] ?? null }),
      then: (resolve: (v: unknown) => void) => {
        if (op.kind === "update") {
          rows().forEach((r) => Object.assign(r, (op as { values: Record<string, unknown> }).values));
          resolve({ error: null });
        } else resolve({ data: rows(), error: null });
      },
    };
    return builder;
  };
  return { tables, client: { from } as never };
}

const subEvent = (status: string, occurred_at: string, price = PADDLE_PRICE_IDS.starter): PaddleEvent => ({
  event_id: `evt_${status}_${occurred_at}`,
  event_type: `subscription.${status === "active" ? "activated" : status}`,
  occurred_at,
  data: {
    id: "sub_1",
    status,
    customer_id: "ctm_1",
    custom_data: { user_id: "user-1" },
    items: [{ price: { id: price } }],
    current_billing_period: { ends_at: "2027-01-09T00:00:00Z" },
  },
});

describe("handlePaddleEvent", () => {
  it("activates the plan and remembers the Paddle customer", async () => {
    const { tables, client } = fakeAdmin();
    const res = await handlePaddleEvent(client, subEvent("active", "2026-12-09T10:00:00Z"));
    expect(res).toMatchObject({ handled: true, plan: "starter" });
    expect(tables.profiles[0]).toMatchObject({ plan: "starter", paddle_customer_id: "ctm_1" });
  });

  it("downgrades to free when the subscription is canceled", async () => {
    const { tables, client } = fakeAdmin();
    await handlePaddleEvent(client, subEvent("active", "2026-12-09T10:00:00Z"));
    await handlePaddleEvent(client, subEvent("canceled", "2026-12-10T10:00:00Z"));
    expect(tables.profiles[0].plan).toBe("free");
  });

  it("ignores an older event that arrives late", async () => {
    const { tables, client } = fakeAdmin();
    await handlePaddleEvent(client, subEvent("canceled", "2026-12-10T10:00:00Z"));
    await handlePaddleEvent(client, subEvent("active", "2026-12-09T10:00:00Z"));
    expect(tables.profiles[0].plan).toBe("free");
    expect(tables.subscriptions[0].status).toBe("canceled");
  });

  it("finds the user by Paddle customer when custom data is missing", async () => {
    const { tables, client } = fakeAdmin();
    tables.profiles[0].paddle_customer_id = "ctm_1";
    const event = subEvent("active", "2026-12-09T10:00:00Z", PADDLE_PRICE_IDS.premium);
    event.data.custom_data = null;
    expect(await handlePaddleEvent(client, event)).toMatchObject({ handled: true, plan: "premium" });
  });

  it("skips unknown prices and events for unknown users", async () => {
    const { client } = fakeAdmin();
    expect((await handlePaddleEvent(client, subEvent("active", "2026-12-09T10:00:00Z", "pri_other"))).handled).toBe(false);
    const stranger = subEvent("active", "2026-12-09T10:00:00Z");
    stranger.data.custom_data = null;
    stranger.data.customer_id = "ctm_unknown";
    expect((await handlePaddleEvent(client, stranger)).handled).toBe(false);
  });
});
