"use client";

import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useVideoJob } from "@/hooks/use-video-job";
import { VideoResult } from "@/components/VideoResult";
import type { VideoJob } from "@/lib/videos";

/** Share page body: the video when ready, live progress while it renders. */
export function SharedVideo({ initial }: { initial: VideoJob }) {
  const live = useVideoJob(initial.status === "done" || initial.status === "failed" ? null : initial.id, initial);
  const job = live ?? initial;
  if (job.status === "done") return <VideoResult job={job} />;
  if (job.status === "failed") return <p className="text-center text-destructive">This video failed to render.</p>;
  return (
    <div className="max-w-xl mx-auto text-center py-12" aria-live="polite">
      <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-4" aria-hidden />
      <p className="font-medium mb-4">{job.stage || "Rendering..."}</p>
      <Progress value={job.progress} className="h-2" />
    </div>
  );
}
