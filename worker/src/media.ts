import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// Remotion ships an ffmpeg/ffprobe build next to its compositor binary; reuse it.
// It has a small filter set (no afade/silenceremove): use `volume` expressions for fades.
function ffmpegDir() {
  if (process.env.FFMPEG_DIR) return process.env.FFMPEG_DIR;
  const require = createRequire(import.meta.url);
  const pkg = `@remotion/compositor-${process.platform}-${process.arch}${process.platform === "linux" ? "-gnu" : ""}`;
  return dirname(require.resolve(`${pkg}/package.json`));
}

function run(tool: "ffmpeg" | "ffprobe", args: string[]): Promise<string> {
  const dir = ffmpegDir();
  return new Promise((resolve, reject) => {
    const proc = spawn(join(dir, tool), ["-hide_banner", "-loglevel", "error", ...args], {
      env: { ...process.env, LD_LIBRARY_PATH: [dir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") },
    });
    let out = "";
    let err = "";
    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", (d) => (err += d));
    proc.on("error", reject);
    proc.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${tool} failed: ${err.slice(-300)}`))));
  });
}

export const ffmpeg = (args: string[]) => run("ffmpeg", args).then(() => undefined);

/** Length of an audio or video file in seconds. */
export async function mediaDuration(file: string): Promise<number> {
  const out = await run("ffprobe", ["-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  const sec = Number(out.trim());
  if (!Number.isFinite(sec) || sec <= 0) throw new Error(`Could not read the length of ${file}`);
  return sec;
}
