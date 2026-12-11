import { readFileSync } from "node:fs";
import { totalmem } from "node:os";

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
