export type VideoStyle = "clean" | "aurora" | "midnight" | "duo";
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

export type WalkthroughProps = {
  siteTitle: string;
  siteUrl: string;
  style: VideoStyle;
  aspect: Aspect;
  watermark: boolean;
  desktop: TourPage[];
  mobile: TourPage[];
};

export const FPS = 30;

export const DIMENSIONS: Record<Aspect, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
};
