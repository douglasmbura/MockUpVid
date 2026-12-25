import { describe, expect, it } from "vitest";
import { buildSegments, devicesFor, duckAmount, primaryPages, totalFrames } from "./timeline";
import { FPS, type TourPage, type WalkthroughProps } from "./types";

const page = (h: number, next = true): TourPage => ({
  src: "x.png", url: "https://a.com", title: "A", viewportWidth: 1440, viewportHeight: 900, pageHeight: h, imageWidth: 2880,
  next: next ? { x: 1000, y: 20, width: 60, height: 20, label: "Pricing" } : undefined,
});
const props = (desktop: TourPage[], extra: Partial<WalkthroughProps> = {}): WalkthroughProps => ({
  siteTitle: "A", siteUrl: "https://a.com", style: "aurora", aspect: "16:9", watermark: true, desktop, mobile: [], ...extra,
});

describe("video length", () => {
  it.each([
    ["three long pages", [page(5400), page(5400), page(5400, false)]],
    ["three short pages", [page(1200), page(1500), page(900, false)]],
    ["one long page", [page(5400, false)]],
    ["one short page", [page(1000, false)]],
  ])("%s lands between 15 and 30 seconds", (_name, pages) => {
    const seconds = totalFrames(props(pages)) / FPS;
    expect(seconds).toBeGreaterThanOrEqual(15);
    expect(seconds).toBeLessThanOrEqual(30);
  });
});

describe("voice-over timing", () => {
  const pages = [page(5400), page(1200), page(900, false)];

  it("keeps each page on screen long enough for its narration", () => {
    const pageMin = [400, 300, 250];
    const segs = buildSegments(pages, { intro: 80, outro: 90, pageMin });
    expect(segs[0].start).toBe(80);
    segs.forEach((s, i) => {
      // narration must end before the cursor clicks (or the last page's end hold)
      const limit = i < segs.length - 1 ? s.cursorEnd : s.clickEnd;
      expect(limit).toBeGreaterThanOrEqual(pageMin[i]);
    });
    expect(totalFrames(props(pages, { timing: { intro: 80, outro: 90, pageMin } }))).toBe(segs[2].start + segs[2].duration + 90);
  });

  it("doesn't shorten the tour when narration is brief", () => {
    const plain = buildSegments(pages);
    const voiced = buildSegments(pages, { intro: 0, outro: 0, pageMin: [10, 10, 10] });
    expect(voiced.map((s) => s.duration)).toEqual(plain.map((s) => s.duration));
  });
});

describe("music ducking", () => {
  const clips = [{ src: "a.wav", text: "Hi.", from: 100, frames: 50 }];
  it("is fully down while speaking and back up after the release", () => {
    expect(duckAmount(50, clips)).toBe(0);
    expect(duckAmount(96, clips)).toBeCloseTo(0.5);
    expect(duckAmount(120, clips)).toBe(1);
    expect(duckAmount(160, clips)).toBeCloseTo(0.5);
    expect(duckAmount(200, clips)).toBe(0);
  });
});

describe("devices per style", () => {
  it.each([
    ["aurora", "16:9", true, false],
    ["aurora", "9:16", false, true],
    ["duo", "9:16", true, true],
    ["duo3d", "9:16", true, true],
    ["laptop3d", "9:16", true, false],
    ["phone3d", "16:9", false, true],
  ] as const)("%s in %s", (style, aspect, desktop, mobile) => {
    expect(devicesFor({ style, aspect })).toEqual({ desktop, mobile });
  });

  it("tours the phone's page in the phone style, even when desktop pages were read for the script", () => {
    expect(primaryPages({ style: "phone3d", aspect: "16:9", desktop: ["d"], mobile: ["m"] })).toEqual(["m"]);
  });
});
