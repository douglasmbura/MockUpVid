"use client";

import { useCallback, useState } from "react";
import { Clapperboard, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useVideoJob } from "@/hooks/use-video-job";
import { Turnstile, turnstileEnabled } from "@/components/Turnstile";
import { VideoResult } from "@/components/VideoResult";
import { AudioOptions, type AudioChoice } from "@/components/AudioOptions";
import { cn } from "@/lib/utils";
import { VIDEO_ASPECTS, VIDEO_STYLES, type VideoAspect, type VideoStyle } from "@/lib/videos";

/** Pick a style and aspect, render a walkthrough video, watch live progress, then download or share. */
export function VideoMaker({ url, onAuthRequired, onLimit }: { url: string; onAuthRequired?: () => void; onLimit?: (msg: string) => void }) {
  const { toast } = useToast();
  const [style, setStyle] = useState<VideoStyle>("aurora");
  const [aspect, setAspect] = useState<VideoAspect>("16:9");
  const [audio, setAudio] = useState<AudioChoice>({ voice: "hannah", music: null, captions: true });
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const job = useVideoJob(jobId);
  const onToken = useCallback((t: string | null) => setToken(t), []);

  const start = async () => {
    setStarting(true);
    try {
      const res = await fetch("/api/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, style, aspect, ...audio, turnstileToken: token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) return onAuthRequired?.();
      if (res.status === 402) return onLimit?.(data.error);
      if (!res.ok) throw new Error(data.error || "Could not start your video.");
      setJobId(data.id);
    } catch (err) {
      toast({ title: "Video not started", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setStarting(false);
    }
  };

  const busy = starting || (!!job && job.status !== "done" && job.status !== "failed") || (!!jobId && !job);

  return (
    <section className="glass rounded-2xl p-6 max-w-4xl mx-auto mb-12" aria-labelledby="video-maker">
      <div className="flex items-center gap-3 mb-5">
        <Clapperboard className="w-5 h-5 text-primary" aria-hidden />
        <h2 id="video-maker" className="text-xl font-semibold">Promo video</h2>
      </div>

      {job?.status === "done" ? (
        <>
          <VideoResult job={job} />
          <div className="mt-4 text-center">
            <Button variant="ghost" onClick={() => setJobId(null)}>
              <RotateCcw className="w-4 h-4 mr-2" aria-hidden /> Make another style
            </Button>
          </div>
        </>
      ) : busy ? (
        <div className="py-6 max-w-xl mx-auto text-center" aria-live="polite">
          <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-4" aria-hidden />
          <p className="font-medium mb-1">
            {job?.status === "queued"
              ? job.queuePosition && job.queuePosition > 1
                ? `In line: ${job.queuePosition - 1} video${job.queuePosition > 2 ? "s" : ""} ahead of yours`
                : "Starting your video..."
              : job?.stage || "Starting your video..."}
          </p>
          <p className="text-sm text-muted-foreground mb-4">{job?.voice ? "Usually ready in two to three minutes." : "Usually ready in about a minute."}</p>
          <Progress value={job?.progress ?? 2} className="h-2" />
        </div>
      ) : (
        <>
          {job?.status === "failed" && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {job.error || "That video failed to render."} Try again or pick another style.
            </p>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5" role="radiogroup" aria-label="Video style">
            {VIDEO_STYLES.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={style === s.id}
                onClick={() => setStyle(s.id)}
                className={cn(
                  "rounded-xl border p-2 text-left transition-all",
                  style === s.id ? "border-primary shadow-[0_0_0_1px_hsl(var(--primary))]" : "border-border/60 hover:border-primary/50",
                )}
              >
                <div className="h-16 rounded-lg mb-2" style={{ background: s.preview }} aria-hidden />
                <div className="font-medium text-sm">{s.name}</div>
                <div className="text-xs text-muted-foreground">{s.description}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 mb-5" role="radiogroup" aria-label="Aspect ratio">
            {VIDEO_ASPECTS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={aspect === a.id}
                onClick={() => setAspect(a.id)}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-sm transition-colors",
                  aspect === a.id ? "border-primary bg-primary/15 text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground",
                )}
                title={a.hint}
              >
                {a.label} <span className="hidden sm:inline text-xs opacity-70">· {a.hint}</span>
              </button>
            ))}
          </div>
          <AudioOptions value={audio} onChange={setAudio} />
          <Turnstile onToken={onToken} />
          <div className="flex justify-center mt-4">
            <Button size="lg" onClick={start} disabled={turnstileEnabled && !token}>
              <Clapperboard className="w-4 h-4 mr-2" aria-hidden /> Create video
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground mt-3">
            1080p MP4, GIF and poster image. {audio.voice ? "About 30–50 seconds with the voice-over." : "15–30 seconds long."}
          </p>
        </>
      )}
    </section>
  );
}
