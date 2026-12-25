/**
 * Local smoke test: renders a job without Supabase.
 * Usage: tsx src/sample.ts <url> [style] [aspect] [voice] [music.mp3] [captions] [plan.json]
 * plan.json is a VideoPlan (length, scenes, pages): see src/script.ts.
 * e.g.   tsx src/sample.ts https://example.com aurora 16:9 hannah ./song.mp3 captions
 */
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { runJob } from "./pipeline.js";
import { prepareTrack } from "./library.js";
import type { Aspect, VideoStyle } from "./remotion/types.js";

const [url = "https://example.com", style = "aurora", aspect = "16:9", voice = "", music = "", captions = "", plan = ""] = process.argv.slice(2);
const out = join(process.cwd(), "out", `${style}-${aspect.replace(":", "x")}${voice ? `-${voice}` : ""}`);
await mkdir(out, { recursive: true });
const t0 = Date.now();
const result = await runJob(
  { id: "sample", url, style: style as VideoStyle, aspect: aspect as Aspect, watermark: true, voice: voice || null, music: music ? "local" : null, captions: captions === "captions", script: plan ? JSON.parse(await readFile(plan, "utf8")) : null },
  async (path, file) => {
    const dest = join(out, path.split("/").pop()!);
    await copyFile(file, dest);
    return dest;
  },
  (p, s) => process.stdout.write(`\r${String(Math.round(p)).padStart(3)}% ${s.padEnd(40)}`),
  async (_id, dir) => {
    const file = join(dir, "music.mp3");
    return { file, seconds: await prepareTrack(music, file) };
  },
);
console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s`, result);
