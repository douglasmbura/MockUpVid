/** Local smoke test: renders a job without Supabase. Usage: tsx src/sample.ts <url> [style] [aspect] */
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { runJob } from "./pipeline.js";
import type { Aspect, VideoStyle } from "./remotion/types.js";

const [url = "https://example.com", style = "aurora", aspect = "16:9"] = process.argv.slice(2);
const out = join(process.cwd(), "out", `${style}-${aspect.replace(":", "x")}`);
await mkdir(out, { recursive: true });
const t0 = Date.now();
const result = await runJob(
  { id: "sample", url, style: style as VideoStyle, aspect: aspect as Aspect, watermark: true },
  async (path, file) => {
    const dest = join(out, path.split("/").pop()!);
    await copyFile(file, dest);
    return dest;
  },
  (p, s) => process.stdout.write(`\r${String(Math.round(p)).padStart(3)}% ${s.padEnd(40)}`),
);
console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s`, result);
