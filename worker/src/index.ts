import { hostname } from "node:os";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { runJob, type JobInput } from "./pipeline.js";
import { getBundle } from "./render.js";
import { describeError, normalizeSupabaseUrl } from "./config.js";
import { gb, memoryLimitBytes, memoryReport } from "./memory.js";
import { fetchTrack, syncMusic, syncVoiceSamples } from "./library.js";
import { is3d } from "./remotion/timeline.js";
import { ttsProvider } from "./voices.js";

const configured = normalizeSupabaseUrl(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if ("error" in configured) {
  console.error(configured.error);
  process.exit(1);
}
if (!key) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is not set. Use the secret key (sb_secret_...) or the legacy service_role key.");
  process.exit(1);
}
if (configured.note) console.warn(configured.note);
const url = configured.url;
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const WORKER_ID = `${hostname()}-${process.pid}`;
const BUCKET = process.env.RENDERS_BUCKET || "renders";
const POLL_MS = Number(process.env.POLL_INTERVAL_MS) || 1500;
// Voice-over videos run longer (script, recording, a longer render).
const JOB_TIMEOUT_MS = Number(process.env.JOB_TIMEOUT_MS) || 5 * 60 * 1000;
// 3-D devices take about twice as long to draw as the flat styles.
const TIMEOUT_FACTOR_3D = 1.6;
const VOICE_JOB_TIMEOUT_MS = Number(process.env.VOICE_JOB_TIMEOUT_MS) || 9 * 60 * 1000;

// Repeated identical errors are logged once a minute, not on every poll.
const lastLogged = new Map<string, number>();
function logOnce(message: string) {
  const now = Date.now();
  if (now - (lastLogged.get(message) ?? 0) < 60_000) return;
  lastLogged.set(message, now);
  console.error(message);
}

// Idle heartbeat so the app's /api/health can see this worker. Never fatal: the table is optional.
const status = { jobsDone: 0, lastError: null as string | null };
const startedAt = new Date().toISOString();
async function beat() {
  const { error } = await supabase.from("worker_heartbeats").upsert({
    id: WORKER_ID,
    started_at: startedAt,
    last_seen: new Date().toISOString(),
    jobs_done: status.jobsDone,
    last_error: status.lastError,
  });
  if (error) logOnce("heartbeat failed: " + describeError(error));
}

async function upload(path: string, file: string, contentType: string): Promise<string> {
  const body = await readFile(file);
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType, upsert: true, cacheControl: "31536000" });
  if (error) throw new Error(`Upload failed for ${path}: ${error.message}`);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

function progressReporter(id: string) {
  let last = 0;
  let pending: Record<string, unknown> | null = null;
  const flush = async () => {
    if (!pending) return;
    const patch = pending;
    pending = null;
    await supabase.from("render_jobs").update({ ...patch, heartbeat_at: new Date().toISOString() }).eq("id", id);
  };
  return {
    report: (progress: number, stage: string, status?: string) => {
      pending = { progress: Math.max(1, Math.min(99, Math.round(progress))), stage, ...(status ? { status } : {}) };
      if (Date.now() - last > 700) {
        last = Date.now();
        void flush();
      }
    },
    flush,
  };
}

async function processNext(): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_render_job", { p_worker_id: WORKER_ID });
  if (error) {
    status.lastError = `claim failed: ${describeError(error)}`.slice(0, 300);
    logOnce(status.lastError);
    return false;
  }
  const job = (data as JobInput[] | null)?.[0];
  if (!job) return false;

  const started = Date.now();
  console.log(`[${job.id}] ${job.url} style=${job.style} aspect=${job.aspect} voice=${job.voice ?? "-"} music=${job.music ?? "-"}`);
  const progress = progressReporter(job.id);
  try {
    const result = await Promise.race([
      runJob(job, upload, progress.report, (id, dir) => fetchTrack(supabase, id, dir)),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Rendering took too long.")), (job.voice ? VOICE_JOB_TIMEOUT_MS : JOB_TIMEOUT_MS) * (is3d(job.style) ? TIMEOUT_FACTOR_3D : 1))),
    ]);
    await progress.flush();
    const done = { status: "done", progress: 100, stage: "Done", title: result.title, outputs: result.outputs, finished_at: new Date().toISOString() };
    const saved = await supabase.from("render_jobs").update({ ...done, script: result.script }).eq("id", job.id);
    // Before the voice-over migration there is no script column: save the rest.
    if (saved.error) await supabase.from("render_jobs").update(done).eq("id", job.id);
    status.jobsDone += 1;
    console.log(`[${job.id}] done in ${((Date.now() - started) / 1000).toFixed(1)}s (${memoryReport()})`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${job.id}] failed:`, message);
    status.lastError = `job failed: ${message}`.slice(0, 300);
    await progress.flush();
    await supabase
      .from("render_jobs")
      .update({ status: "failed", stage: "Failed", error: message.slice(0, 300), finished_at: new Date().toISOString() })
      .eq("id", job.id);
  }
  return true;
}

async function main() {
  console.log(`Worker ${WORKER_ID} starting; connecting to ${url}`);
  const check = await supabase.from("render_jobs").select("id", { count: "exact", head: true }).eq("status", "queued");
  if (check.error) console.error(`Database check failed: ${describeError(check.error)}. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.`);
  else console.log(`Database connected: ${check.count ?? 0} video(s) waiting.`);
  await beat();
  const timer = setInterval(() => void beat(), 15_000);
  console.log(memoryReport());
  if (memoryLimitBytes() < 3.5 * 1024 ** 3) {
    console.warn(
      `Only ${gb(memoryLimitBytes())} of memory: rendering needs about 4 GB and may be killed. ` +
        "Raise it in Railway → service → Settings → Deploy → Resource Limits.",
    );
  }
  console.log(process.env.REMOTION_BUNDLE_DIR ? "Loading video templates..." : "Bundling video templates...");
  try {
    await getBundle();
  } catch (err) {
    status.lastError = `bundle failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300);
    await beat();
    throw err;
  }
  console.log(`Ready. Waiting for jobs. (${memoryReport()})`);
  console.log(
    `Voice-over: ${ttsProvider() === "elevenlabs" ? "ElevenLabs" : "built-in Kokoro voices"}; script writer: ${
      process.env.ANTHROPIC_API_KEY?.trim() ? "Claude" : "page headings (set ANTHROPIC_API_KEY for written scripts)"
    }.`,
  );
  if (process.env.LIBRARY_SYNC !== "false") {
    // Voice samples first (about 30 s, only when missing): the voice engine shouldn't share memory with a render.
    await syncVoiceSamples(supabase).catch((e) => console.error("voice samples:", e));
    // The music import is light (ffmpeg) and runs in the background while jobs are processed.
    void syncMusic(supabase).catch((e) => console.error("music library:", e));
  }
  let stopping = false;
  process.on("SIGTERM", () => (stopping = true));
  process.on("SIGINT", () => (stopping = true));
  while (!stopping) {
    const worked = await processNext().catch((e) => {
      console.error("worker loop error:", e);
      return false;
    });
    if (!worked) await new Promise((r) => setTimeout(r, POLL_MS));
  }
  clearInterval(timer);
  console.log("Worker stopped.");
}

void main();
