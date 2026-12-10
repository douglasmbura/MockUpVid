import { describe, expect, it } from "vitest";
import { consumeGuestCapture, guestRecentlyCaptured, visitorHash } from "./guest";
import { GUEST_LIMITS } from "./features";

// No SUPABASE_SERVICE_ROLE_KEY in tests, so the in-memory fallback is exercised.
describe("guest limits (in-memory fallback)", () => {
  it("allows up to the per-visitor limit, then blocks", async () => {
    const visitor = "visitor-a";
    for (let i = 0; i < GUEST_LIMITS.perVisitorPerDay; i++) {
      expect((await consumeGuestCapture(visitor, `https://a.com/${i}`)).allowed).toBe(true);
    }
    expect(await consumeGuestCapture(visitor, "https://a.com/x")).toEqual({ allowed: false, reason: "visitor" });
  });

  it("refunds a failed capture", async () => {
    const visitor = "visitor-b";
    for (let i = 0; i < GUEST_LIMITS.perVisitorPerDay - 1; i++) await consumeGuestCapture(visitor, `https://b.com/${i}`);
    const last = await consumeGuestCapture(visitor, "https://b.com/last");
    expect(last.allowed).toBe(true);
    if (last.allowed) await last.refund();
    expect((await consumeGuestCapture(visitor, "https://b.com/again")).allowed).toBe(true);
  });

  it("lets navigation ride on a recent capture of the same URL only", async () => {
    await consumeGuestCapture("visitor-c", "https://c.com/");
    expect(await guestRecentlyCaptured("visitor-c", "https://c.com/")).toBe(true);
    expect(await guestRecentlyCaptured("visitor-c", "https://other.com/")).toBe(false);
    expect(await guestRecentlyCaptured("visitor-d", "https://c.com/")).toBe(false);
  });

  it("hashes visitors by forwarded IP without storing it", () => {
    const req = (ip: string) => new Request("https://x.test", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });
    expect(visitorHash(req("1.2.3.4"))).toBe(visitorHash(req("1.2.3.4")));
    expect(visitorHash(req("1.2.3.4"))).not.toBe(visitorHash(req("5.6.7.8")));
    expect(visitorHash(req("1.2.3.4"))).not.toContain("1.2.3.4");
  });
});
