import { FPS, type Timing } from "./remotion/types.js";
import { MIN_PAGE, OUTRO } from "./remotion/timeline.js";

// Voice-over placement, in frames.
const LEAD = 8; // before the first word, and before the call to action on the closing card
const GAP = 6; // between sentences
const SCENE_GAP = 10; // between scenes
const MAX_EXTRA_GAP = 14; // spare time is first spread between scenes, up to this much each
const TAIL = 24; // after the last word

/** Recorded scenes: the length in frames of each sentence, and which toured page (index) it is about. */
export type SpokenScene = { frames: number[]; page?: number };

export type Schedule = {
  timing: Timing;
  /** Start frame of each sentence, per scene, on the video timeline. */
  starts: number[][];
  /** How many of the captured pages fit. */
  pageCount: number;
  total: number;
};

const sceneFrames = (s: SpokenScene) => s.frames.reduce((a, b) => a + b, 0) + GAP * Math.max(0, s.frames.length - 1);

/** Frames a script needs from first to last word, including the pauses around it. */
export function narrationFrames(scenes: SpokenScene[]): number {
  if (!scenes.length) return 0;
  return LEAD + scenes.reduce((t, s) => t + sceneFrames(s), 0) + SCENE_GAP * (scenes.length - 1) + TAIL;
}

/**
 * Lays the voice-over and the page tour onto a video of exactly `lengthSec` (longer only when the
 * script doesn't fit). The last scene plays over the closing card. Pages change when the script
 * starts talking about them, otherwise at the sentence nearest an even split.
 */
export function buildSchedule(lengthSec: number, scenes: SpokenScene[], capturedPages: number): Schedule {
  const total = Math.max(Math.round(lengthSec * FPS), narrationFrames(scenes));
  const body = scenes.slice(0, -1);
  const closing = scenes[scenes.length - 1];
  const outro = Math.max(OUTRO, closing ? LEAD + sceneFrames(closing) + TAIL : 0);
  const outroStart = total - outro;

  const spare = total - narrationFrames(scenes);
  const extra = body.length ? Math.min(MAX_EXTRA_GAP, Math.floor(Math.max(0, spare) / body.length)) : 0;
  const starts: number[][] = [];
  let t = LEAD;
  const place = (s: SpokenScene) => {
    starts.push(s.frames.map((f) => ((t += f + GAP), t - f - GAP)));
    t += SCENE_GAP - GAP + extra;
  };
  body.forEach(place);
  if (closing) {
    t = Math.max(body.length ? t : 0, outroStart + LEAD);
    place(closing);
  }

  // The title card, then the tour.
  const intro = Math.round((lengthSec <= 15 ? 1.6 : 2.4) * FPS);
  const tour = Math.max(MIN_PAGE, outroStart - intro);
  const pageCount = Math.max(1, Math.min(capturedPages, Math.floor(tour / MIN_PAGE)));
  const sentences = body.flatMap((_, i) => starts[i]);
  const cuts = [intro];
  for (let i = 1; i < pageCount; i++) {
    const min = cuts[i - 1] + MIN_PAGE;
    const max = intro + tour - MIN_PAGE * (pageCount - i);
    const even = intro + Math.round((tour * i) / pageCount);
    const about = body.findIndex((s) => s.page === i);
    const near = sentences.reduce((best, s) => (Math.abs(s - even) < Math.abs(best - even) ? s : best), Infinity);
    const wish = about >= 0 ? starts[about][0] : Math.abs(near - even) < tour / pageCount / 2 ? near : even;
    // The new page slides in just ahead of the words about it.
    cuts.push(Math.min(max, Math.max(min, wish - 6)));
  }
  const pageExact = cuts.map((c, i) => (cuts[i + 1] ?? intro + tour) - c);
  return { timing: { intro, outro, pageMin: [], pageExact }, starts, pageCount, total: intro + tour + outro };
}
