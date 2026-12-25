import { describe, expect, it } from "vitest";
import { captureViewport, screenSize, type DeviceType } from "./devices";

describe("devices", () => {
  it.each(["mobile", "tablet", "laptop", "desktop"] as DeviceType[])("captures %s in the shape of its screen", (type) => {
    const v = captureViewport(type);
    const s = screenSize(type);
    expect(Math.abs(v.width / v.height - s.width / s.height)).toBeLessThan(0.005);
  });

  it("uses phone and tablet widths, not desktop ones", () => {
    expect(captureViewport("mobile").width).toBe(390);
    expect(captureViewport("tablet").width).toBe(820);
  });
});
