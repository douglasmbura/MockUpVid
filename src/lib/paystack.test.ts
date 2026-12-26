import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { planFromName, verifyPaystackSignature } from "./paystack";

const body = '{"event":"charge.success","data":{"reference":"mv-1"}}';
const now = Date.parse("2026-12-26T12:00:00Z");
const keys = { webhookSecret: "whsec_test", secretKey: "sk_test_1" };
const sign = (key: string, text: string) => createHmac("sha512", key).update(text).digest("hex");
const signed = (secret = keys.webhookSecret, t = now / 1000, extra = "") => new Headers({ "Paystack-Signature": `t=${t},${extra}v1=whk_1:${sign(secret, `${t}.${body}`)}` });

describe("verifyPaystackSignature", () => {
  it("accepts the webhook secret, also while a secret is being rotated", () => {
    expect(verifyPaystackSignature(body, signed(), keys, now)).toBe(true);
    expect(verifyPaystackSignature(body, signed(undefined, undefined, `v1=whk_0:${"0".repeat(128)},`), keys, now)).toBe(true);
  });

  it("accepts the older signature made with the secret key", () => {
    expect(verifyPaystackSignature(body, new Headers({ "x-paystack-signature": sign(keys.secretKey, body) }), keys, now)).toBe(true);
  });

  it("rejects wrong keys, changed bodies, old events and missing signatures", () => {
    expect(verifyPaystackSignature(body, signed("whsec_other"), keys, now)).toBe(false);
    expect(verifyPaystackSignature(`${body} `, signed(), keys, now)).toBe(false);
    expect(verifyPaystackSignature(body, signed(undefined, now / 1000 - 301), keys, now)).toBe(false);
    expect(verifyPaystackSignature(body, new Headers({ "x-paystack-signature": "" }), keys, now)).toBe(false);
    expect(verifyPaystackSignature(body, new Headers(), keys, now)).toBe(false);
    expect(verifyPaystackSignature(body, new Headers({ "x-paystack-signature": sign("", body) }), {}, now)).toBe(false);
  });
});

it("recognises our Paystack plans by name", () => {
  expect(planFromName("MockupVid Premium (yearly)")).toEqual({ plan: "premium", cycle: "yearly" });
  expect(planFromName("Someone else's plan")).toBeNull();
  expect(planFromName(undefined)).toBeNull();
});
