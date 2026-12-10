import { FPS, type TourPage, type WalkthroughProps } from "./types";

export const INTRO = Math.round(1.5 * FPS);
export const OUTRO = Math.round(2 * FPS);
const ENTER = 14;
const HOLD = 10;
const SCROLL_UP = 16;
const CURSOR = 22;
const CLICK = 10;
const END_HOLD = 12;

export type Segment = {
  page: TourPage;
  index: number;
  start: number;
  /** Frame offsets relative to `start`. */
  scrollStart: number;
  scrollEnd: number;
  scrollUpEnd: number;
  cursorEnd: number;
  clickEnd: number;
  duration: number;
  /** Max scroll distance in CSS px. */
  scrollMax: number;
};

/**
 * Frames spent scrolling a page: ~600 CSS px per second, 3–6 s per page. A single-page tour
 * scrolls more slowly (11–16 s) so every video lands in the 15–30 s range.
 */
function scrollFrames(scrollMax: number, pageCount: number) {
  const [min, max] = pageCount === 1 ? [11, 16] : [3, 6];
  return Math.round(Math.min(max, Math.max(min, scrollMax / 600)) * FPS);
}

export function buildSegments(pages: TourPage[]): Segment[] {
  const segments: Segment[] = [];
  let t = INTRO;
  pages.forEach((page, index) => {
    const scrollMax = Math.max(0, page.pageHeight - page.viewportHeight);
    const scrollStart = ENTER + HOLD;
    const scrollEnd = scrollStart + (scrollMax > 0 ? scrollFrames(scrollMax, pages.length) : 0);
    const hasNext = !!page.next && index < pages.length - 1;
    const scrollUpEnd = hasNext ? scrollEnd + SCROLL_UP : scrollEnd;
    const cursorEnd = hasNext ? scrollUpEnd + CURSOR : scrollUpEnd;
    const clickEnd = hasNext ? cursorEnd + CLICK : cursorEnd + END_HOLD;
    segments.push({ page, index, start: t, scrollStart, scrollEnd, scrollUpEnd, cursorEnd, clickEnd, duration: clickEnd, scrollMax });
    t += clickEnd;
  });
  return segments;
}

export function totalFrames(props: WalkthroughProps): number {
  const primary = props.style === "duo" || props.aspect !== "9:16" ? props.desktop : props.mobile;
  const pages = primary.length ? primary : props.desktop.length ? props.desktop : props.mobile;
  const segs = buildSegments(pages);
  const last = segs[segs.length - 1];
  return (last ? last.start + last.duration : INTRO) + OUTRO;
}
