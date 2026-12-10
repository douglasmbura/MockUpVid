"use client";

import { useEffect, useState } from "react";
import type { VideoJob } from "@/lib/videos";

/** Polls a render job until it finishes. */
export function useVideoJob(id: string | null, initial?: VideoJob | null) {
  const [job, setJob] = useState<VideoJob | null>(initial ?? null);

  useEffect(() => {
    if (!id) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch(`/api/videos/${id}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as VideoJob;
          if (stop) return;
          setJob(data);
          if (data.status === "done" || data.status === "failed") return;
        }
      } catch {
        // network blip: keep polling
      }
      if (!stop) timer = setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  return job;
}
