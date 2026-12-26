import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { captureTour, type CapturedPage } from "./capture.js";
import { renderAll, serveDir } from "./render.js";
import { buildSchedule, narrationFrames } from "./schedule.js";
import { fallbackScenes, pagesForLength, readPlan, splitSentences, type Scene } from "./script.js";
import { speak, type SpokenLine } from "./tts.js";
import { engineFor, findVoice, type Voice } from "./voices.js";
import { devicesFor, is3d, primaryPages } from "./remotion/timeline.js";
import { FPS, type Aspect, type TourPage, type VideoStyle, type WalkthroughProps } from "./remotion/types.js";

export type JobInput = {
  id: string;
  url: string;
  style: VideoStyle;
  aspect: Aspect;
  watermark: boolean;
  /** The customer's logo (Premium), uploaded through the app. */
  logo_url?: string | null;
  /** Voice id from src/voices.ts, or null for no voice-over. */
  voice?: string | null;
  /** Music track id from the library, or null for no music. */
  music?: string | null;
  captions?: boolean;
  /** The approved video plan: see VideoPlan in src/script.ts. */
  script?: unknown;
};

export type Uploader = (path: string, file: string, contentType: string) => Promise<string>;

export type ProgressFn = (progress: number, stage: string, status?: "capturing" | "rendering" | "uploading") => void;

/** Copies a library track into the job folder; null when the track doesn't exist. */
export type MusicFetcher = (id: string, dir: string) => Promise<{ file: string; seconds: number } | null>;

export type JobResult = { title: string; outputs: { mp4: string; gif: string; poster: string; pages: string[] } };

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

/** Copies the logo into the job folder. A logo that can't be read is left out; the video still gets made. */
async function saveLogo(url: string, dir: string, base: string): Promise<string | undefined> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await sharp(Buffer.from(await res.arrayBuffer())).trim().resize({ width: 780, height: 224, fit: "inside" }).png().toFile(join(dir, "logo.png"));
    return `${base}/logo.png`;
  } catch (err) {
    console.warn("logo skipped:", err instanceof Error ? err.message : err);
    return undefined;
  }
}

const framesOf = (s: SpokenLine) => Math.ceil(s.seconds * FPS);
/** Fastest the voice may speak to make a script fit the chosen length; beyond this it sounds rushed. */
const MAX_SPEED = 1.12;

const samePage = (a: string, b: string) => {
  const key = (u: string) => new URL(u).pathname.replace(/\/$/, "").toLowerCase();
  return URL.canParse(a) && URL.canParse(b) && key(a) === key(b);
};

/** Records the script, one group of sentences per scene. */
async function recordScenes(scenes: Scene[], voice: Voice, lengthSec: number, dir: string): Promise<SpokenLine[][]> {
  const lines = scenes.map((s) => splitSentences(s.text));
  const record = async (prefix: string, speed: number) => {
    const spoken = await speak(lines.flat(), voice, dir, prefix, speed);
    let k = 0;
    return lines.map((l) => l.map(() => spoken[k++]));
  };
  const spoken = await record("vo", 1);
  const over = narrationFrames(spoken.map((s) => ({ frames: s.map(framesOf) }))) / (lengthSec * FPS);
  if (over <= 1.02 || engineFor(voice) === "elevenlabs") return spoken;
  return record("vo-fast", Math.min(MAX_SPEED, over * 1.02));
}

/** Capture → voice → render → upload for one job. Progress: capture 0–35%, voice 35–45%, render 45–92%, upload 92–100%. */
export async function runJob(job: JobInput, upload: Uploader, progress: ProgressFn, fetchMusic?: MusicFetcher): Promise<JobResult> {
  const t0 = Date.now();
  const dir = await mkdtemp(join(tmpdir(), `mv-${job.id}-`));
  const { server, base } = await serveDir(dir);
  try {
    const plan = readPlan(job.script);
    const voice = findVoice(job.voice);
    const { desktop: needDesktop, mobile: needMobile } = devicesFor(job);
    const tour = { url: job.url, outDir: dir, maxPages: pagesForLength(plan.lengthSec), tourUrls: plan.pages };
    const onProgress = (f: number, s: string) => progress(2 + f * 32, s, "capturing");

    const [desktop, mobile] = await Promise.all([
      needDesktop ? captureTour({ ...tour, device: "desktop", onProgress }) : Promise.resolve([]),
      // Beside a desktop, the phone shows one page; on its own it takes the tour.
      needMobile ? captureTour({ ...tour, device: "mobile", ...(needDesktop ? { maxPages: 1 } : { onProgress }) }) : Promise.resolve([]),
    ]);
    const first = desktop[0] ?? mobile[0];
    if (!first) throw new Error("We couldn't capture that website.");

    const title = plan.name ?? (first.title || new URL(job.url).hostname).split(/\s[|–—-]\s/)[0].trim().slice(0, 60);
    const props: WalkthroughProps = {
      siteTitle: title,
      siteUrl: job.url,
      style: job.style,
      aspect: job.aspect,
      watermark: job.watermark,
      logo: job.logo_url ? await saveLogo(job.logo_url, dir, base) : undefined,
      desktop: await toTourPages(desktop, base, is3d(job.style) ? WIDTH_3D.desktop : undefined),
      mobile: await toTourPages(mobile, base, is3d(job.style) ? WIDTH_3D.mobile : undefined),
    };

    let scenes: Scene[] = [];
    let spoken: SpokenLine[][] = [];
    if (voice) {
      progress(37, "Recording the voice-over", "capturing");
      scenes = plan.scenes.length ? plan.scenes : fallbackScenes(title, job.url, first.content);
      spoken = await recordScenes(scenes, voice, plan.lengthSec, dir);
    }

    const toured = primaryPages(props);
    const schedule = buildSchedule(
      plan.lengthSec,
      spoken.map((lines, i) => {
        const page = scenes[i].page ? toured.findIndex((p) => samePage(p.url, scenes[i].page!)) : -1;
        return { frames: lines.map(framesOf), ...(page > 0 ? { page } : {}) };
      }),
      toured.length,
    );
    toured.splice(schedule.pageCount); // the same array as props.desktop or props.mobile
    props.timing = schedule.timing;

    const music = job.music && fetchMusic ? await fetchMusic(job.music, dir).catch((e) => (console.warn("music unavailable:", e), null)) : null;
    if (spoken.length || music) {
      props.audio = {
        narration: spoken.flatMap((lines, i) =>
          lines.map((l, j) => ({ src: `${base}/${l.file.split("/").pop()}`, text: l.text, from: schedule.starts[i][j], frames: framesOf(l) })),
        ),
        music: music ? { src: `${base}/${music.file.split("/").pop()}`, seconds: music.seconds } : undefined,
        captions: !!job.captions && spoken.length > 0,
      };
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
      [...desktop, ...mobile].map((p, i) => upload(`${prefix}/page-${i}-${p.file.includes("mobile") ? "mobile" : "desktop"}.png`, p.file, "image/png")),
    );
    return { title, outputs: { mp4, gif, poster, pages } };
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
