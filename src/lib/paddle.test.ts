import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyPaddleSignature } from "./paddle";

const secret = "pdl_ntfset_test_secret";
const body = JSON.stringify({ event_type: "subscription.created" });
const sign = (ts: number, payload = body, key = secret) =>
  `ts=${ts};h1=${createHmac("sha256", key).update(`${ts}:${payload}`).digest("hex")}`;

describe("verifyPaddleSignature", () => {
  const now = 1_765_000_000_000;
  const ts = Math.floor(now / 1000);

  it("accepts a valid signature", () => {
    expect(verifyPaddleSignature(body, sign(ts), secret, { now })).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyPaddleSignature(body + " ", sign(ts), secret, { now })).toBe(false);
  });
  it("rejects the wrong secret", () => {
    expect(verifyPaddleSignature(body, sign(ts, body, "other"), secret, { now })).toBe(false);
  });
  it("rejects an old timestamp", () => {
    expect(verifyPaddleSignature(body, sign(ts - 3600), secret, { now })).toBe(false);
  });
  it("rejects missing or malformed headers", () => {
    expect(verifyPaddleSignature(body, null, secret, { now })).toBe(false);
    expect(verifyPaddleSignature(body, "garbage", secret, { now })).toBe(false);
    expect(verifyPaddleSignature(body, `ts=${ts};h1=zz`, secret, { now })).toBe(false);
  });
});
