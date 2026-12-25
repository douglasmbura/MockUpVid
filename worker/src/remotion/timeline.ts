import { FPS, type Timing, type TourPage, type VideoAudio, type VideoStyle, type WalkthroughProps } from "./types";

export const INTRO = Math.round(1.5 * FPS);
export const OUTRO = Math.round(2 * FPS);
const ENTER = 14;
const HOLD = 10;
const SCROLL_UP = 16;
const CURSOR = 22;
const CLICK = 10;
const END_HOLD = 12;
/** Fastest comfortable scroll when the page's time on screen is fixed, in CSS px per second. */
const MAX_SCROLL_SPEED = 900;
/** Shortest a page can stay on screen: arrive, scroll a little, and click through to the next one. */
export const MIN_PAGE = ENTER + HOLD + SCROLL_UP + CURSOR + CLICK + 30;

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

export const introFrames = (timing?: Timing) => Math.max(INTRO, timing?.intro ?? 0);
export const outroFrames = (timing?: Timing) => Math.max(OUTRO, timing?.outro ?? 0);

/**
 * Lays out the tour. `timing.pageMin[i]` is how many frames page i must stay on screen before
 * the cursor heads for the next link (or the outro starts): scrolling is slowed to fill it.
 */
export function buildSegments(pages: TourPage[], timing?: Timing): Segment[] {
  const segments: Segment[] = [];
  let t = introFrames(timing);
  pages.forEach((page, index) => {
    let scrollMax = Math.max(0, page.pageHeight - page.viewportHeight);
    const scrollStart = ENTER + HOLD;
    let scrollEnd = scrollStart + (scrollMax > 0 ? scrollFrames(scrollMax, pages.length) : 0);
    const isLast = index === pages.length - 1;
    // Without a link to click, the page scrolls back up and the next one simply slides in.
    const hasNext = !!page.next && !isLast;
    const after = (isLast ? 0 : SCROLL_UP) + (hasNext ? CURSOR + CLICK : END_HOLD);
    // Narration may run while the cursor travels, but must end before the click (or the outro).
    const available = hasNext ? scrollEnd + SCROLL_UP + CURSOR : scrollEnd + (isLast ? 0 : SCROLL_UP) + END_HOLD;
    const exact = timing?.pageExact?.[index];
    if (exact) {
      scrollEnd = Math.max(scrollStart, Math.round(exact) - after);
      // Short on time: show the top part of the page at a readable pace, not all of it in a blur.
      scrollMax = Math.min(scrollMax, ((scrollEnd - scrollStart) / FPS) * MAX_SCROLL_SPEED);
    } else {
      scrollEnd += Math.max(0, Math.round(timing?.pageMin[index] ?? 0) - available);
    }
    const scrollUpEnd = isLast ? scrollEnd : scrollEnd + SCROLL_UP;
    const cursorEnd = hasNext ? scrollUpEnd + CURSOR : scrollUpEnd;
    const clickEnd = hasNext ? cursorEnd + CLICK : cursorEnd + END_HOLD;
    segments.push({ page, index, start: t, scrollStart, scrollEnd, scrollUpEnd, cursorEnd, clickEnd, duration: clickEnd, scrollMax });
    t += clickEnd;
  });
  return segments;
}

/** Styles drawn as real 3-D devices (Walkthrough3D) instead of flat frames. */
export const is3d = (style: VideoStyle) => style === "laptop3d" || style === "phone3d" || style === "duo3d";

/** Which captures a video shows: the tour runs on the desktop pages whenever there are any. */
export function devicesFor({ style, aspect }: Pick<WalkthroughProps, "style" | "aspect">): { desktop: boolean; mobile: boolean } {
  if (style === "duo" || style === "duo3d") return { desktop: true, mobile: true };
  if (style === "laptop3d") return { desktop: true, mobile: false };
  if (style === "phone3d") return { desktop: false, mobile: true };
  return { desktop: aspect !== "9:16", mobile: aspect === "9:16" };
}

/** The pages the main device tours (desktop, or the phone when the video has no desktop). */
export function primaryPages<T>(props: Pick<WalkthroughProps, "style" | "aspect"> & { desktop: T[]; mobile: T[] }): T[] {
  const primary = devicesFor(props).desktop ? props.desktop : props.mobile;
  return primary.length ? primary : props.desktop.length ? props.desktop : props.mobile;
}

export function totalFrames(props: WalkthroughProps): number {
  const segs = buildSegments(primaryPages(props), props.timing);
  const last = segs[segs.length - 1];
  return (last ? last.start + last.duration : introFrames(props.timing)) + outroFrames(props.timing);
}

const DUCK_ATTACK = 8;
const DUCK_RELEASE = 20;

/** 1 while someone is speaking, easing to 0 around each line, so the music dips under the voice. */
export function duckAmount(frame: number, clips: VideoAudio["narration"]): number {
  let d = 0;
  for (const c of clips) {
    const end = c.from + c.frames;
    const v =
      frame < c.from - DUCK_ATTACK || frame > end + DUCK_RELEASE
        ? 0
        : frame < c.from
          ? (frame - (c.from - DUCK_ATTACK)) / DUCK_ATTACK
          : frame <= end
            ? 1
            : 1 - (frame - end) / DUCK_RELEASE;
    d = Math.max(d, v);
  }
  return d;
}

