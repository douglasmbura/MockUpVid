import { isBlockedUrl, normalizePublicUrl } from "@/lib/url";

/** What we learned about a business from its website. Users can edit it before anything is made. */
export type Brief = {
  name: string;
  /** What the business does, in one or two sentences. */
  offer: string;
  audience: string;
  /** The customer's problem or wish. */
  problem: string;
  benefits: string[];
  /** Numbers, customers, awards or guarantees stated on the site. */
  proof: string[];
  cta: string;
  /** Music mood that suits the brand (one of MOODS). */
  mood: string;
  /** Key pages after the home page, best first. */
  pages: Array<{ url: string; title: string; about: string }>;
};

/** Music moods from the library that suit a promo video. */
export const MOODS = ["Upbeat", "Warm & Emotional", "Chill", "Jazz & Groove"] as const;

export type VideoLength = 15 | 30 | 60;
export type SceneKind = "problem" | "offer" | "benefits" | "proof" | "cta";
/** One beat of the voice-over. `page` is the site page to show while it is spoken. */
export type Scene = { kind: SceneKind; text: string; page?: string };

/** The approved video (`name` goes on the title and closing cards), stored in render_jobs.script and read by the worker (worker/src/script.ts). */
export type VideoPlan = { name?: string; lengthSec: VideoLength; scenes: Scene[]; pages: string[] };

export const VIDEO_LENGTHS: Array<{ sec: VideoLength; name: string; hint: string; pages: number; words: number; scenes: SceneKind[] }> = [
  { sec: 15, name: "Social ad", hint: "One clear message for Reels, TikTok, Shorts and paid ads", pages: 2, words: 30, scenes: ["offer", "benefits", "cta"] },
  { sec: 30, name: "Promo", hint: "The full pitch in one sitting: homepage, email, LinkedIn and ads", pages: 3, words: 66, scenes: ["problem", "offer", "benefits", "cta"] },
  { sec: 60, name: "Explainer", hint: "More detail and proof, for a homepage or a sales page", pages: 4, words: 138, scenes: ["problem", "offer", "benefits", "proof", "cta"] },
];
export const DEFAULT_LENGTH: VideoLength = 30;
export const isVideoLength = (v: unknown): v is VideoLength => VIDEO_LENGTHS.some((l) => l.sec === v);
export const lengthOf = (sec: VideoLength) => VIDEO_LENGTHS.find((l) => l.sec === sec)!;

export const SCENE_LABELS: Record<SceneKind, string> = {
  problem: "The customer's problem",
  offer: "What you offer",
  benefits: "Why choose you",
  proof: "Proof",
  cta: "Call to action",
};

export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const sentenceCount = (s: string) => s.split(/[.!?]+(?:\s|$)/).filter((x) => x.trim()).length;

/** Roughly how long a script takes to speak: 2.6 words a second, plus pauses. */
export function estimateSeconds(scenes: Scene[]): number {
  const spoken = scenes.filter((s) => s.text.trim());
  if (!spoken.length) return 0;
  const words = spoken.reduce((t, s) => t + wordCount(s.text), 0);
  const sentences = spoken.reduce((t, s) => t + Math.max(1, sentenceCount(s.text)), 0);
  return words / 2.6 + sentences * 0.2 + spoken.length * 0.15 + 1;
}

/** The voice can speak up to 12% faster to fit; a script longer than that must be trimmed. */
export const fitsLength = (scenes: Scene[], sec: VideoLength) => estimateSeconds(scenes) <= sec * 1.1;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown, items: number, max: number) =>
  (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).slice(0, items);

const siteHost = (url: string) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");

/** Accepts a URL only when it is a public page on the same website. */
export function samePublicSite(value: unknown, siteUrl: string): string | null {
  const url = normalizePublicUrl(value);
  return url && siteHost(url) === siteHost(siteUrl) && !isBlockedUrl(url) ? url : null;
}

/** Cleans a brief that came from a model or from the browser. */
export function cleanBrief(value: unknown, siteUrl: string): Brief {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const pages = (Array.isArray(v.pages) ? v.pages : [])
    .map((p) => ({ url: samePublicSite(p?.url, siteUrl), title: str(p?.title, 80), about: str(p?.about, 200) }))
    .filter((p): p is Brief["pages"][number] => !!p.url)
    .slice(0, 5);
  return {
    name: str(v.name, 80) || siteHost(siteUrl),
    offer: str(v.offer, 400),
    audience: str(v.audience, 200),
    problem: str(v.problem, 300),
    benefits: list(v.benefits, 6, 200),
    proof: list(v.proof, 4, 200),
    cta: str(v.cta, 160),
    mood: MOODS.find((m) => m === v.mood) ?? "Upbeat",
    pages,
  };
}

/** Cleans a script that came from a model or from the browser: known scenes, in order, without empty ones. */
export function cleanScenes(value: unknown, siteUrl: string): Scene[] {
  const kinds = Object.keys(SCENE_LABELS) as SceneKind[];
  const items = Array.isArray(value) ? value : [];
  return kinds.flatMap((kind) => {
    const s = items.find((x) => x?.kind === kind);
    const text = str(s?.text, 900);
    if (!text) return [];
    const page = samePublicSite(s.page, siteUrl);
    return [{ kind, text, ...(page ? { page } : {}) }];
  });
}

/** The pages a video tours after the home page: those the script talks about first, then the other key pages. */
export function tourPages(scenes: Scene[], briefPages: string[], lengthSec: VideoLength): string[] {
  const all = [...scenes.flatMap((s) => (s.page ? [s.page] : [])), ...briefPages];
  return Array.from(new Set(all)).slice(0, lengthOf(lengthSec).pages - 1);
}
