import type { PageContent } from "./capture.js";

/** One beat of the voice-over. `page` is the site page that should be on screen while it is spoken. */
export type Scene = { kind: string; text: string; page?: string };

/**
 * What the user approved in the app (render_jobs.script): the business name, the video length, the voice-over script and
 * the pages to tour. The app writes the script (src/lib/scriptwriter.ts); the worker only narrates it.
 */
export type VideoPlan = { name?: string; lengthSec: number; scenes: Scene[]; pages: string[] };

const LENGTHS = [15, 30, 60];
const DEFAULT_LENGTH = 30;

/** Reads a job's plan, filling in defaults for jobs queued without one. */
export function readPlan(value: unknown): VideoPlan {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof VideoPlan, unknown>>;
  const scenes = (Array.isArray(v.scenes) ? v.scenes : [])
    .filter((s): s is Scene => !!s && typeof s.text === "string" && !!s.text.trim())
    .map((s) => ({ kind: String(s.kind), text: s.text.trim(), ...(typeof s.page === "string" ? { page: s.page } : {}) }));
  return {
    ...(typeof v.name === "string" && v.name.trim() ? { name: v.name.trim().slice(0, 60) } : {}),
    lengthSec: LENGTHS.includes(v.lengthSec as number) ? (v.lengthSec as number) : DEFAULT_LENGTH,
    scenes,
    pages: (Array.isArray(v.pages) ? v.pages : []).filter((p): p is string => typeof p === "string"),
  };
}

/** How many pages fit comfortably in a video of this length. */
export const pagesForLength = (lengthSec: number) => (lengthSec <= 15 ? 2 : lengthSec <= 30 ? 3 : 4);

export const splitSentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘'])/)
    .map((s) => s.trim())
    .filter(Boolean);

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const asSentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** A plain script from the home page's own words, for a voice-over job that arrived without one. */
export function fallbackScenes(siteTitle: string, siteUrl: string, content?: PageContent): Scene[] {
  const short = (s?: string) => (s && wordCount(s) <= 16 ? s : undefined);
  const tagline = short(content?.description ? splitSentences(content.description)[0] : undefined) ?? short(content?.headings[0]);
  const points = (content?.headings ?? []).filter((h) => wordCount(h) >= 3 && wordCount(h) <= 16 && h !== tagline).slice(1, 4);
  return [
    { kind: "offer", text: tagline ? `Meet ${siteTitle}. ${asSentence(tagline)}` : `Meet ${siteTitle}.` },
    ...(points.length ? [{ kind: "benefits", text: points.map(asSentence).join(" ") }] : []),
    { kind: "cta", text: `Visit ${new URL(siteUrl).hostname.replace(/^www\./, "")} to get started today.` },
  ];
}
