import { createServer, type Server } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { ffmpeg } from "./media.js";
import type { WalkthroughProps } from "./remotion/types.js";

let bundlePromise: Promise<string> | null = null;

/** Bundles the Remotion templates with webpack. Memory-hungry: run at build time when possible. */
export function bundleTemplates(outDir?: string): Promise<string> {
  const entry = join(fileURLToPath(new URL(".", import.meta.url)), "remotion", "index.ts");
  return bundle({ entryPoint: entry, onProgress: () => undefined, ...(outDir ? { outDir } : {}) });
}

/**
 * Returns the templates bundle: the one built into the image (REMOTION_BUNDLE_DIR, see Dockerfile),
 * otherwise bundles once per process.
 */
export function getBundle(): Promise<string> {
  if (!bundlePromise) {
    const prebuilt = process.env.REMOTION_BUNDLE_DIR;
    bundlePromise =
      prebuilt && existsSync(join(prebuilt, "index.html")) ? Promise.resolve(prebuilt) : bundleTemplates();
  }
  return bundlePromise;
}

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", wav: "audio/wav", mp3: "audio/mpeg" };

/** Serves a job's screenshots and audio to Remotion's headless browser over localhost. */
export function serveDir(dir: string): Promise<{ server: Server; base: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const name = basename(decodeURIComponent((req.url ?? "/").split("?")[0]));
      const file = join(dir, name);
      try {
        const { size } = statSync(file);
        const type = TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
        res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Access-Control-Allow-Origin": "*" });
        createReadStream(file).pipe(res);
      } catch {
        res.writeHead(404).end();
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

const browserExecutable = () => process.env.REMOTION_BROWSER_PATH || undefined;
const concurrency = () => Number(process.env.RENDER_CONCURRENCY) || null;

const GIF_SECONDS = 15;

export type RenderOutputs = { mp4: string; gif: string; poster: string };

export async function renderAll(
  props: WalkthroughProps,
  outDir: string,
  onProgress?: (fraction: number, stage: string) => void,
): Promise<RenderOutputs> {
  const serveUrl = await getBundle();
  const inputProps = props as unknown as Record<string, unknown>;
  const composition = await selectComposition({ serveUrl, id: "Walkthrough", inputProps, browserExecutable: browserExecutable() });

  const mp4 = join(outDir, "video.mp4");
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 20,
    outputLocation: mp4,
    inputProps,
    browserExecutable: browserExecutable(),
    concurrency: concurrency(),
    imageFormat: "jpeg",
    jpegQuality: 92,
    chromiumOptions: { gl: "swangle" },
    onProgress: ({ progress }) => onProgress?.(progress * 0.85, "Rendering video"),
  });

  // Poster and GIF come from the finished MP4 with ffmpeg: much faster than rendering frames again.
  onProgress?.(0.85, "Making GIF and preview image");
  const poster = join(outDir, "poster.jpg");
  const posterAt = Math.min(composition.durationInFrames / composition.fps - 0.1, 2.4);
  await ffmpeg(["-y", "-ss", String(posterAt), "-i", mp4, "-frames:v", "1", "-q:v", "2", poster]);

  const gif = join(outDir, "video.gif");
  // Long GIFs run to tens of megabytes: keep it to a short preview.
  const gifWidth = composition.width >= composition.height ? 720 : 480;
  await ffmpeg([
    "-y", "-t", String(GIF_SECONDS), "-i", mp4,
    "-r", "12", "-vf", `scale=${gifWidth}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    "-loop", "0", gif,
  ]);
  onProgress?.(1, "Finishing");

  return { mp4, gif, poster };
}
