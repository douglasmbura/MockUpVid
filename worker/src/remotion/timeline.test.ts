import { describe, expect, it } from "vitest";
import { totalFrames } from "./timeline";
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
