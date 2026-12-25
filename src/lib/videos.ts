export type VideoStyle = "clean" | "aurora" | "midnight" | "duo" | "duo3d" | "laptop3d" | "phone3d";
export type VideoAspect = "16:9" | "9:16" | "1:1";

export type VideoStyleOption = {
  id: VideoStyle;
  name: string;
  description: string;
  /** CSS background shown when there is no image. */
  preview: string;
  group?: "3d" | "flat";
  /** Thumbnail under /public. */
  image?: string;
};

const STUDIO = "radial-gradient(ellipse at 50% 40%,#f8fafd,#cddbe4)";

export const VIDEO_STYLES: VideoStyleOption[] = [
  { id: "duo3d", name: "3-D Laptop + Phone", description: "Both devices in a studio, in your site's colour", preview: STUDIO, group: "3d", image: "/styles/duo3d.jpg" },
  { id: "laptop3d", name: "3-D Laptop", description: "Opens up, then tours your pages", preview: STUDIO, group: "3d", image: "/styles/laptop3d.jpg" },
  { id: "phone3d", name: "3-D Phone", description: "Turns in and scrolls your mobile site", preview: STUDIO, group: "3d", image: "/styles/phone3d.jpg" },
  { id: "aurora", name: "Aurora", description: "Glowing gradient, gentle 3D tilt", preview: "linear-gradient(135deg,#2dd4bf,#7c3aed 60%,#0ea5e9)", group: "flat", image: "/styles/aurora.jpg" },
  { id: "duo", name: "Duo", description: "Desktop and phone side by side", preview: "linear-gradient(135deg,#0d1020,#7c3aed)", group: "flat", image: "/styles/duo.jpg" },
  { id: "midnight", name: "Midnight", description: "Dark grid with a teal glow", preview: "radial-gradient(circle at 50% 60%,#14524b,#070b14 70%)", group: "flat", image: "/styles/midnight.jpg" },
  { id: "clean", name: "Clean", description: "Bright, minimal, product-page ready", preview: "linear-gradient(160deg,#f7f9fc,#dfe7f2)", group: "flat", image: "/styles/clean.jpg" },
];

export const VIDEO_ASPECTS: Array<{ id: VideoAspect; label: string; hint: string }> = [
  { id: "16:9", label: "16:9", hint: "YouTube, websites, decks" },
  { id: "9:16", label: "9:16", hint: "Reels, TikTok, Shorts" },
  { id: "1:1", label: "1:1", hint: "LinkedIn, X, Instagram" },
];

export const isVideoStyle = (v: unknown): v is VideoStyle => VIDEO_STYLES.some((s) => s.id === v);
export const isVideoAspect = (v: unknown): v is VideoAspect => VIDEO_ASPECTS.some((a) => a.id === v);

export type VideoJob = {
  id: string;
  url: string;
  style: VideoStyle;
  aspect: VideoAspect;
  status: "queued" | "capturing" | "rendering" | "uploading" | "done" | "failed";
  progress: number;
  stage: string | null;
  error: string | null;
  title: string | null;
  outputs: { mp4?: string; gif?: string; poster?: string; pages?: string[] };
  watermark: boolean;
  /** Voice id when the video has a voice-over. */
  voice: string | null;
  /** Music track id when the video has background music. */
  music: string | null;
  queuePosition?: number;
  createdAt: string;
};
