import { describe, expect, it } from "vitest";
import { captureInParallel, renderConcurrency } from "./memory";

const GiB = 1024 ** 3;

describe("renderConcurrency", () => {
  it("uses one tab on a 1 GB container even when the host reports many CPUs", () => {
    expect(renderConcurrency(1 * GiB, 48, undefined)).toBe(1);
  });
  it("scales with memory up to 4 tabs", () => {
    expect(renderConcurrency(4 * GiB, 48, undefined)).toBe(3);
    expect(renderConcurrency(8 * GiB, 48, undefined)).toBe(4);
  });
  it("never uses more tabs than CPUs", () => {
    expect(renderConcurrency(8 * GiB, 2, undefined)).toBe(2);
  });
  it("respects RENDER_CONCURRENCY", () => {
    expect(renderConcurrency(1 * GiB, 48, "6")).toBe(6);
    expect(renderConcurrency(1 * GiB, 48, "abc")).toBe(1);
  });
});

describe("captureInParallel", () => {
  it("captures one device at a time under 3 GB", () => {
    expect(captureInParallel(1 * GiB)).toBe(false);
    expect(captureInParallel(4 * GiB)).toBe(true);
  });
});
