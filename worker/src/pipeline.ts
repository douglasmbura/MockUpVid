import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { captureTour, type CapturedPage } from "./capture.js";
import { renderAll, serveDir } from "./render.js";
import { captureInParallel } from "./memory.js";
import type { Aspect, TourPage, VideoStyle, WalkthroughProps } from "./remotion/types.js";

export type JobInput = { id: string; url: string; style: VideoStyle; aspect: Aspect; watermark: boolean };

export type Uploader = (path: string, file: string, contentType: string) => Promise<string>;

export type ProgressFn = (progress: number, stage: string, status?: "capturing" | "rendering" | "uploading") => void;

export type JobResult = { title: string; outputs: { mp4: string; gif: string; poster: string; pages: string[] } };

async function toTourPages(pages: CapturedPage[], base: string): Promise<TourPage[]> {
  return Promise.all(
    pages.map(async (p) => {
      const meta = await sharp(p.file).metadata();
      return {
        src: `${base}/${p.file.split("/").pop()}`,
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

/** Capture → render → upload for one job. Progress: capture 0–40%, render 40–92%, upload 92–100%. */
export async function runJob(job: JobInput, upload: Uploader, progress: ProgressFn): Promise<JobResult> {
  const t0 = Date.now();
  const dir = await mkdtemp(join(tmpdir(), `mv-${job.id}-`));
  const { server, base } = await serveDir(dir);
  try {
    const needDesktop = job.style === "duo" || job.aspect !== "9:16";
    const needMobile = job.style === "duo" || job.aspect === "9:16";

    const captureDesktop = () =>
      needDesktop
        ? captureTour({ url: job.url, outDir: dir, device: "desktop", maxPages: 3, onProgress: (f, s) => progress(2 + f * 36, s, "capturing") })
        : Promise.resolve([]);
    const captureMobile = () => (needMobile ? captureTour({ url: job.url, outDir: dir, device: "mobile", maxPages: 1 }) : Promise.resolve([]));
    // Each capture runs its own Chromium; on a small container run them one at a time.
    const [desktop, mobile] = captureInParallel()
      ? await Promise.all([captureDesktop(), captureMobile()])
      : [await captureDesktop(), await captureMobile()];
    const first = desktop[0] ?? mobile[0];
    if (!first) throw new Error("We couldn't capture that website.");

    const title = (first.title || new URL(job.url).hostname).split(/\s[|–—-]\s/)[0].trim().slice(0, 60);
    const props: WalkthroughProps = {
      siteTitle: title,
      siteUrl: job.url,
      style: job.style,
      aspect: job.aspect,
      watermark: job.watermark,
      desktop: await toTourPages(desktop, base),
      mobile: await toTourPages(mobile, base),
    };

    const tCapture = Date.now();
    progress(40, "Rendering video", "rendering");
    const out = await renderAll(props, dir, (f, s) => progress(40 + f * 52, s, "rendering"));

    if (process.env.DEBUG_TIMING) console.log(`\ncapture ${((tCapture - t0) / 1000).toFixed(1)}s, render ${((Date.now() - tCapture) / 1000).toFixed(1)}s`);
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

