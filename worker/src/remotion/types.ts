export type VideoStyle = "clean" | "aurora" | "midnight" | "duo" | "laptop3d" | "phone3d" | "duo3d";
export type Aspect = "16:9" | "9:16" | "1:1";

export type TourPage = {
  src: string;
  url: string;
  title: string;
  viewportWidth: number;
  viewportHeight: number;
  pageHeight: number;
  /** Pixel width of the PNG (viewportWidth * deviceScaleFactor). */
  imageWidth: number;
  next?: { x: number; y: number; width: number; height: number; label: string };
};

/** One spoken sentence, placed on the video timeline. */
export type NarrationClip = { src: string; text: string; from: number; frames: number };

export type VideoAudio = {
  narration: NarrationClip[];
  /** Background music, looped and ducked under the narration. */
  music?: { src: string; seconds: number };
  /** Show the narration as on-screen captions. */
  captions: boolean;
};

/**
 * Frame counts that override the defaults. `pageMin` is the least time each page stays on screen;
 * `pageExact`, when given, is exactly how long, so the video lands on the length the user picked.
 */
export type Timing = { intro: number; outro: number; pageMin: number[]; pageExact?: number[] };

export type WalkthroughProps = {
  siteTitle: string;
  siteUrl: string;
  style: VideoStyle;
  aspect: Aspect;
  watermark: boolean;
  /** The customer's own logo, shown in the corner instead of the mark. */
  logo?: string;
  desktop: TourPage[];
  mobile: TourPage[];
  audio?: VideoAudio;
  timing?: Timing;
};

export const FPS = 30;

export const DIMENSIONS: Record<Aspect, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
};
