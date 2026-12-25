import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { captureTour, type CapturedPage } from "./capture.js";
import { renderAll, serveDir } from "./render.js";
import { writeScript, type Script } from "./script.js";
import { speak } from "./tts.js";
import { findVoice } from "./voices.js";
import { buildSegments, devicesFor, is3d, primaryPages } from "./remotion/timeline.js";
import { FPS, type Aspect, type NarrationClip, type Timing, type TourPage, type VideoAudio, type VideoStyle, type WalkthroughProps } from "./remotion/types.js";

export type JobInput = {
  id: string;
  url: string;
  style: VideoStyle;
  aspect: Aspect;
  watermark: boolean;
  /** Voice id from src/voices.ts, or null for no voice-over. */
  voice?: string | null;
  /** Music track id from the library, or null for no music. */
  music?: string | null;
  captions?: boolean;
};

export type Uploader = (path: string, file: string, contentType: string) => Promise<string>;

export type ProgressFn = (progress: number, stage: string, status?: "capturing" | "rendering" | "uploading") => void;

/** Copies a library track into the job folder; null when the track doesn't exist. */
export type MusicFetcher = (id: string, dir: string) => Promise<{ file: string; seconds: number } | null>;

export type JobResult = { title: string; outputs: { mp4: string; gif: string; poster: string; pages: string[] }; script: Script | null };

// 3-D screens are drawn at most this wide, so smaller screenshots look the same and save a lot of memory.
const WIDTH_3D = { desktop: 1600, mobile: 900 };

/** `maxWidth` makes smaller copies for the video; the originals stay as they are for the PNG export. */
async function toTourPages(pages: CapturedPage[], base: string, maxWidth?: number): Promise<TourPage[]> {
  return Promise.all(
    pages.map(async (p) => {
      let file = p.file;
      if (maxWidth) {
        file = p.file.replace(/\.png$/, "-3d.jpg");
        await sharp(p.file).resize({ width: maxWidth, withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toFile(file);
      }
      const meta = await sharp(file).metadata();
      return {
        src: `${base}/${file.split("/").pop()}`,
        url: p.url,
        title: p.title,
        viewportWidth: p.viewportWidth,
        viewportHeight: p.viewportHeight,
        pageHeight: p.pageHeight,
        imageWidth: meta.width ?? p.viewportWidth,
        next: p.next,
      };
    }),
  );
}

const splitSentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
    .map((s) => s.trim())
    .filter(Boolean);

// Voice-over placement, in frames.
const LEAD = 8; // after a card or page appears, before the first word
const GAP = 6; // between sentences
const PAGE_LEAD = 12; // a new page slides in for 14 frames
const TAIL = 8;
const MAX_INTRO = 3 * FPS;

/**
 * Writes the script, records it and lays it on the timeline, stretching the tour so every page
 * stays on screen while it is being described.
 */
export async function buildVoiceOver(
  job: JobInput,
  props: WalkthroughProps,
  captured: { desktop: CapturedPage[]; mobile: CapturedPage[] },
  dir: string,
  base: string,
  progress: ProgressFn,
): Promise<{ script: Script; narration: NarrationClip[]; timing: Timing } | null> {
  const voice = findVoice(job.voice);
  if (!voice) return null;
  const tourCaptured = primaryPages({ ...props, ...captured });
  // Read the desktop pages too when the phone tours one page: more to talk about.
  const studied = tourCaptured.length === 1 && captured.desktop.length > 1 ? captured.desktop : tourCaptured;

  progress(36, "Writing the voice-over script", "capturing");
  const { script, source } = await writeScript(
    props.siteTitle,
    props.siteUrl,
    studied.map((p) => ({ url: p.url, title: p.title, content: p.content })),
  );
  // When the script covers more pages than the phone shows, it all plays over that one page.
  const pageLines = tourCaptured.length === script.pages.length ? script.pages : [script.pages.flat()];
  console.log(`[${job.id}] script (${source}): ${[script.hook, ...script.pages.flat(), script.cta].join(" ")}`);

  progress(39, "Recording the voice-over", "capturing");
  const groups = [splitSentences(script.hook), ...pageLines, splitSentences(script.cta)];
  const flat = groups.flat();
  const spoken = await speak(flat, voice, dir);
  let k = 0;
  const parts = groups.map((g) => g.map(() => spoken[k++]));
  const framesOf = (s: { seconds: number }) => Math.ceil(s.seconds * FPS);
  const length = (g: typeof spoken) => g.reduce((t, s) => t + framesOf(s), 0) + GAP * Math.max(0, g.length - 1);

  const hook = parts[0];
  const cta = parts[parts.length - 1];
  const pages = parts.slice(1, -1);
  // The title card holds for at most MAX_INTRO; a longer hook carries on over the first page,
  // and that page's own lines wait for it.
  const intro = Math.min(MAX_INTRO, LEAD + length(hook) + 12);
  const hookEnd = LEAD + length(hook);
  const pageStart = (i: number) => (i === 0 ? Math.max(PAGE_LEAD, hookEnd + GAP * 2 - intro) : PAGE_LEAD);
  const timing: Timing = {
    intro,
    outro: LEAD + length(cta) + 24,
    pageMin: pages.map((g, i) => pageStart(i) + length(g) + TAIL),
  };

  const narration: NarrationClip[] = [];
  const place = (g: typeof spoken, start: number) => {
    let t = start;
    for (const s of g) {
      narration.push({ src: `${base}/${s.file.split("/").pop()}`, text: s.text, from: t, frames: framesOf(s) });
      t += framesOf(s) + GAP;
    }
  };
  place(hook, LEAD);
  const segments = buildSegments(primaryPages(props), timing);
  pages.forEach((g, i) => segments[i] && place(g, segments[i].start + pageStart(i)));
  const last = segments[segments.length - 1];
  const outroStart = last ? last.start + last.duration : timing.intro;
  place(cta, outroStart + LEAD);
  return { script, narration, timing };
}

/** Capture → script and voice → render → upload for one job. Progress: capture 0–35%, voice 35–45%, render 45–92%, upload 92–100%. */
export async function runJob(job: JobInput, upload: Uploader, progress: ProgressFn, fetchMusic?: MusicFetcher): Promise<JobResult> {
  const t0 = Date.now();
  const dir = await mkdtemp(join(tmpdir(), `mv-${job.id}-`));
  const { server, base } = await serveDir(dir);
  try {
    const { desktop: needDesktop, mobile: needMobile } = devicesFor(job);
    // Voice-overs of vertical videos read the desktop pages too, for more to talk about.
    const studyDesktop = !needDesktop && !!findVoice(job.voice);

    const [desktop, mobile] = await Promise.all([
      needDesktop || studyDesktop
        ? captureTour({ url: job.url, outDir: dir, device: "desktop", maxPages: 3, onProgress: (f, s) => progress(2 + f * 32, s, "capturing") })
        : Promise.resolve([]),
      needMobile ? captureTour({ url: job.url, outDir: dir, device: "mobile", maxPages: 1 }) : Promise.resolve([]),
    ]);
    const shown = needDesktop ? desktop : [];
    const first = shown[0] ?? mobile[0] ?? desktop[0];
    if (!first) throw new Error("We couldn't capture that website.");

    const title = (first.title || new URL(job.url).hostname).split(/\s[|–—-]\s/)[0].trim().slice(0, 60);
    const props: WalkthroughProps = {
      siteTitle: title,
      siteUrl: job.url,
      style: job.style,
      aspect: job.aspect,
      watermark: job.watermark,
      desktop: await toTourPages(shown, base, is3d(job.style) ? WIDTH_3D.desktop : undefined),
      mobile: await toTourPages(mobile, base, is3d(job.style) ? WIDTH_3D.mobile : undefined),
    };

    const voiceOver = await buildVoiceOver(job, props, { desktop, mobile }, dir, base, progress);
    const music = job.music && fetchMusic ? await fetchMusic(job.music, dir).catch((e) => (console.warn("music unavailable:", e), null)) : null;
    if (voiceOver || music) {
      const audio: VideoAudio = {
        narration: voiceOver?.narration ?? [],
        music: music ? { src: `${base}/${music.file.split("/").pop()}`, seconds: music.seconds } : undefined,
        captions: !!job.captions && !!voiceOver,
      };
      props.audio = audio;
      props.timing = voiceOver?.timing;
    }

    const tCapture = Date.now();
    progress(45, "Rendering video", "rendering");
    const out = await renderAll(props, dir, (f, s) => progress(45 + f * 47, s, "rendering"));

    if (process.env.DEBUG_TIMING) console.log(`\ncapture+voice ${((tCapture - t0) / 1000).toFixed(1)}s, render ${((Date.now() - tCapture) / 1000).toFixed(1)}s`);
    progress(93, "Uploading", "uploading");
    const prefix = `${job.id}`;
    const [mp4, gif, poster] = await Promise.all([
      upload(`${prefix}/mockupvid.mp4`, out.mp4, "video/mp4"),
      upload(`${prefix}/mockupvid.gif`, out.gif, "image/gif"),
      upload(`${prefix}/poster.jpg`, out.poster, "image/jpeg"),
    ]);
    // Device PNGs of each captured page, for the PNG export.
    const pages = await Promise.all(
      [...shown, ...mobile].map((p, i) => upload(`${prefix}/page-${i}-${p.file.includes("mobile") ? "mobile" : "desktop"}.png`, p.file, "image/png")),
    );
    return { title, outputs: { mp4, gif, poster, pages }, script: voiceOver?.script ?? null };
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
