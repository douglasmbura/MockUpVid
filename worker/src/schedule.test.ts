import { describe, expect, it } from "vitest";
import { buildSchedule, type SpokenScene } from "./schedule";
import { buildSegments, totalFrames } from "./remotion/timeline";
import { FPS, type TourPage, type WalkthroughProps } from "./remotion/types";

const page = (next = true): TourPage => ({
  src: "", url: "", title: "", viewportWidth: 1440, viewportHeight: 900, pageHeight: 5400, imageWidth: 2880,
  ...(next ? { next: { x: 0, y: 0, width: 10, height: 10, label: "" } } : {}),
});
const props = (n: number, s: ReturnType<typeof buildSchedule>): WalkthroughProps => ({
  siteTitle: "", siteUrl: "", style: "clean", aspect: "16:9", watermark: false, mobile: [], timing: s.timing,
  desktop: Array.from({ length: n }, () => page()).slice(0, s.pageCount),
});
const scenes = (...lens: number[][]): SpokenScene[] => lens.map((frames) => ({ frames }));

describe("buildSchedule", () => {
  it.each([15, 30, 60])("lands on exactly %i seconds, with and without a voice-over", (sec) => {
    const spoken = scenes([sec * 5, sec * 3], [sec * 5], [sec * 4]);
    for (const s of [buildSchedule(sec, spoken, 4), buildSchedule(sec, [], 4)]) {
      expect(s.total).toBe(sec * FPS);
      expect(totalFrames(props(4, s))).toBe(sec * FPS);
    }
  });

  it("never overlaps sentences and plays the last scene over the closing card", () => {
    const spoken = scenes([90, 60], [120, 80], [100], [90]);
    const s = buildSchedule(30, spoken, 3);
    const flat = spoken.flatMap((sc, i) => sc.frames.map((f, j) => [s.starts[i][j], s.starts[i][j] + f]));
    flat.slice(1).forEach(([from], i) => expect(from).toBeGreaterThan(flat[i][1]));
    const segs = buildSegments(props(3, s).desktop, s.timing);
    expect(s.starts[3][0]).toBeGreaterThanOrEqual(segs[2].start + segs[2].duration);
    expect(flat[flat.length - 1][1]).toBeLessThan(s.total);
  });

  it("scrolls back up before the next page slides in, even without a link to click", () => {
    const s = buildSchedule(30, [], 2);
    const [a, b] = buildSegments([page(false), page(false)], s.timing);
    expect(a.scrollUpEnd).toBeGreaterThan(a.scrollEnd);
    expect(a.start + a.duration).toBe(b.start);
  });

  it("changes page when the script gets to it", () => {
    const s = buildSchedule(30, [{ frames: [120] }, { frames: [150] }, { frames: [150], page: 1 }, { frames: [90] }], 2);
    const segs = buildSegments(props(2, s).desktop, s.timing);
    expect(segs[1].start).toBe(s.starts[2][0] - 6);
  });

  it("grows instead of cutting off a script that is too long, and drops pages that don't fit", () => {
    const long = buildSchedule(15, scenes([400], [300], [120]), 2);
    expect(long.total).toBeGreaterThan(15 * FPS);
    expect(totalFrames(props(2, long))).toBe(long.total);
    expect(buildSchedule(15, scenes([60], [240]), 4).pageCount).toBeLessThan(4);
  });
});
