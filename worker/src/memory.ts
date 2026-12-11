import { readFileSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";

/** The container's memory limit in bytes (cgroup v2 or v1), or the machine's total memory. */
export function memoryLimitBytes(): number {
  for (const file of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      const raw = readFileSync(file, "utf8").trim();
      const n = Number(raw);
      if (raw !== "max" && Number.isFinite(n) && n > 0 && n < 2 ** 60) return n;
    } catch {
      /* not available */
    }
  }
  return totalmem();
}

export const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** One line with the container limit and this process's memory use. */
export function memoryReport(): string {
  const { rss, heapUsed } = process.memoryUsage();
  return `memory: limit ${gb(memoryLimitBytes())}, worker rss ${gb(rss)}, heap ${gb(heapUsed)}`;
}

const GiB = 1024 ** 3;

/**
 * How many browser tabs Remotion may render with at once.
 * Remotion's default is half the CPU count, and inside a container that is often the host's
 * CPU count (dozens), so it opens far more Chrome tabs than the memory limit can hold and the
 * container is killed mid-render. Budget ~1.5 GB for Node, Chrome and ffmpeg, then ~0.75 GB a tab.
 * RENDER_CONCURRENCY still wins when it is set.
 */
export function renderConcurrency(
  limitBytes = memoryLimitBytes(),
  cpus = availableParallelism(),
  override = process.env.RENDER_CONCURRENCY,
): number {
  const forced = Number(override);
  if (Number.isInteger(forced) && forced > 0) return forced;
  const byMemory = Math.floor((limitBytes - 1.5 * GiB) / (0.75 * GiB));
  return Math.max(1, Math.min(4, cpus, byMemory));
}

/** Small containers capture desktop and mobile one after another, so two Chromiums never run at once. */
export function captureInParallel(limitBytes = memoryLimitBytes()): boolean {
  return limitBytes >= 3 * GiB;
}
