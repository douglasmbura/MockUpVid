"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { accountChanged } from "@/hooks/use-account";
import { useToast } from "@/hooks/use-toast";
import { useVideoJob } from "@/hooks/use-video-job";
import { Turnstile, turnstileEnabled } from "@/components/Turnstile";
import { VideoResult } from "@/components/VideoResult";
import { LengthStep } from "@/components/video/LengthStep";
import { MusicStep } from "@/components/video/MusicStep";
import { ScriptStep, type ScriptState } from "@/components/video/ScriptStep";
import { StyleStep } from "@/components/video/StyleStep";
import { VoiceStep } from "@/components/video/VoiceStep";
import { StepHeading } from "@/components/video/shared";
import { AUTH_ENABLED } from "@/lib/features";
import type { MusicTrack } from "@/lib/music";
import { DEFAULT_LENGTH, estimateSeconds, fitsLength, lengthOf, type Brief, type Scene, type VideoLength } from "@/lib/plan";
import { FREE_LENGTH, hasPremiumExtras, isPremiumStyle, videoUnits, type AccountSummary } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { VIDEO_ASPECTS, VIDEO_STYLES, type VideoAspect, type VideoStyle } from "@/lib/videos";
import { VOICES } from "@/lib/voices";

const STEPS = [
  { id: "style", name: "Style" },
  { id: "length", name: "Length" },
  { id: "script", name: "Script" },
  { id: "voice", name: "Voice" },
  { id: "music", name: "Music" },
  { id: "review", name: "Review" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const NO_SCRIPT: ScriptState = { scenes: null, loading: false, error: null };

/** Step-by-step promo video: style, length, script, voice, music, review, then the render. */
export function VideoMaker({
  url,
  brief,
  account,
  onAuthRequired,
  onLimit,
}: {
  url: string;
  brief: Brief;
  account: AccountSummary | null;
  onAuthRequired?: () => void;
  onLimit?: (msg: string) => void;
}) {
  const { toast } = useToast();
  const [step, setStep] = useState<StepId>("style");
  const [reached, setReached] = useState(0);
  // Guests can use everything; accounts get what their plan includes. The server checks again.
  const premium = !AUTH_ENABLED || (!!account && hasPremiumExtras(account.plan));
  const allLengths = !AUTH_ENABLED || (!!account && (account.plan !== "free" || account.pack.videos > 0));
  const [pickedStyle, setStyle] = useState<VideoStyle | null>(null);
  const style = pickedStyle ?? (premium ? VIDEO_STYLES[0] : (VIDEO_STYLES.find((s) => !isPremiumStyle(s.id)) ?? VIDEO_STYLES[0])).id;
  const [aspect, setAspect] = useState<VideoAspect>("16:9");
  const [pickedLength, setLengthSec] = useState<VideoLength | null>(null);
  const lengthSec = pickedLength ?? (allLengths ? DEFAULT_LENGTH : FREE_LENGTH);
  const [useLogo, setUseLogo] = useState(true);
  // One script per summary and length, so going back and forth never loses edits.
  const [scripts, setScripts] = useState<Record<string, ScriptState>>({});
  const requested = useRef(new Set<string>());
  const [voice, setVoice] = useState<string | null>("hannah");
  const [captions, setCaptions] = useState(true);
  const [tracks, setTracks] = useState<MusicTrack[] | null>(null);
  // undefined: not chosen yet, so the suggested track plays.
  const [pickedMusic, setPickedMusic] = useState<string | null | undefined>(undefined);
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const job = useVideoJob(jobId);
  const onToken = useCallback((t: string | null) => setToken(t), []);
  const top = useRef<HTMLElement>(null);

  const index = STEPS.findIndex((s) => s.id === step);
  const scriptKey = `${lengthSec}:${JSON.stringify(brief)}`;
  const script = scripts[scriptKey] ?? NO_SCRIPT;
  const scenes = (script.scenes ?? []).filter((s) => s.text.trim() && lengthOf(lengthSec).scenes.includes(s.kind));
  const music = pickedMusic !== undefined ? pickedMusic : ((tracks?.find((t) => t.mood === brief.mood) ?? tracks?.[0])?.id ?? null);

  useEffect(() => {
    let stop = false;
    fetch("/api/music")
      .then((r) => (r.ok ? r.json() : { tracks: [] }))
      .then((d: { tracks?: MusicTrack[] }) => !stop && setTracks(d.tracks ?? []))
      .catch(() => !stop && setTracks([]));
    return () => {
      stop = true;
    };
  }, []);

  const writeScript = useCallback(
    async (key: string, sec: VideoLength) => {
      const save = (patch: Partial<ScriptState>) => setScripts((all) => ({ ...all, [key]: { ...(all[key] ?? NO_SCRIPT), ...patch } }));
      save({ loading: true, error: null });
      try {
        const res = await fetch("/api/script", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, brief, lengthSec: sec }),
        });
        const data = (await res.json().catch(() => ({}))) as { scenes?: Scene[]; error?: string };
        if (!res.ok || !data.scenes) throw new Error(data.error || "The script couldn't be written.");
        save({ scenes: data.scenes, loading: false });
      } catch (err) {
        save({ loading: false, error: err instanceof Error ? err.message : "The script couldn't be written." });
      }
    },
    [url, brief],
  );

  // Write the script once it's needed: from the script step on, unless there's no voice-over.
  const needsScript = voice !== null && index >= 2;
  useEffect(() => {
    if (!needsScript || requested.current.has(scriptKey)) return;
    requested.current.add(scriptKey);
    void Promise.resolve().then(() => writeScript(scriptKey, lengthSec));
  }, [needsScript, scriptKey, lengthSec, writeScript]);

  const go = (to: StepId) => {
    const i = STEPS.findIndex((s) => s.id === to);
    setStep(to);
    setReached((r) => Math.max(r, i));
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: "start" });
  };

  const scriptReady = voice === null || (!script.loading && scenes.length > 0 && fitsLength(scenes, lengthSec));
  const canLeave = step !== "script" || scriptReady;

  const start = async () => {
    setStarting(true);
    try {
      const res = await fetch("/api/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, style, aspect, name: brief.name, lengthSec, scenes, pages: brief.pages.map((p) => p.url), voice, music, captions, logo: useLogo, turnstileToken: token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) return onAuthRequired?.();
      if (res.status === 402) return onLimit?.(data.error);
      if (!res.ok) throw new Error(data.error || "Could not start your video.");
      setJobId(data.id);
      accountChanged();
    } catch (err) {
      toast({ title: "Video not started", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setStarting(false);
    }
  };

  const videosLeft = account ? Math.max(0, account.videos.limit - account.videos.used) + account.pack.videos : 0;
  const busy = starting || (!!job && job.status !== "done" && job.status !== "failed") || (!!jobId && !job);
  const track = tracks?.find((t) => t.id === music);
  const styleOption = VIDEO_STYLES.find((s) => s.id === style);
  // Longer videos and 3-D devices take more time.
  const slow = lengthSec === 60 || styleOption?.group === "3d";
  const voiceName = VOICES.find((v) => v.id === voice)?.name;

  return (
    <section ref={top} className="glass rounded-2xl p-5 sm:p-6 max-w-4xl mx-auto mb-12 scroll-mt-20" aria-labelledby="video-maker">
      <h2 id="video-maker" className="text-xl font-semibold mb-4">
        Promo video for {brief.name}
      </h2>

      {job?.status === "done" ? (
        <>
          <VideoResult job={job} />
          <div className="mt-4 text-center">
            <Button
              variant="ghost"
              onClick={() => {
                setJobId(null);
                setStep("style");
              }}
            >
              <RotateCcw className="w-4 h-4 mr-2" aria-hidden /> Make another version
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
          <p className="text-sm text-muted-foreground mb-4">{slow ? "This one can take ten minutes or so." : "This usually takes a few minutes."} Keep this page open.</p>
          <Progress value={job?.progress ?? 2} className="h-2" />
        </div>
      ) : (
        <>
          <ol className="flex gap-1.5 sm:gap-2 mb-6" aria-label="Steps">
            {STEPS.map((s, i) => (
              <li key={s.id} className="flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => go(s.id)}
                  disabled={i > reached || (i > index && !canLeave)}
                  aria-current={s.id === step ? "step" : undefined}
                  className="w-full text-left group disabled:cursor-default"
                >
                  <span className={cn("block h-1 rounded-full mb-2", i <= index ? "bg-primary" : "bg-muted")} aria-hidden />
                  <span
                    className={cn(
                      "flex items-center gap-1 text-xs sm:text-sm",
                      s.id === step ? "font-medium text-foreground" : "text-muted-foreground group-enabled:group-hover:text-foreground",
                    )}
                  >
                    {i < index && <Check className="hidden sm:block w-3.5 h-3.5 text-primary shrink-0" aria-hidden />}
                    {s.name}
                  </span>
                </button>
              </li>
            ))}
          </ol>

          {job?.status === "failed" && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {job.error || "That video failed to render."} Try again or pick another style.
            </p>
          )}

          {step === "style" && <StyleStep style={style} aspect={aspect} premium={premium} onStyle={setStyle} onLocked={() => onLimit?.("3-D video styles are part of Premium.")} onAspect={setAspect} />}
          {step === "length" && (
            <LengthStep
              value={lengthSec}
              allLengths={allLengths}
              onChange={setLengthSec}
              onLocked={(sec) => onLimit?.(`${sec}-second videos come with the Launch pack, Standard and Premium.`)}
            />
          )}
          {step === "script" &&
            (voice === null ? (
              <>
                <StepHeading title="No voice-over">Your video plays with music only, so it doesn&apos;t need a script.</StepHeading>
                <Button variant="outline" onClick={() => setVoice("hannah")}>
                  Add a voice-over
                </Button>
              </>
            ) : (
              <ScriptStep
                script={script}
                lengthSec={lengthSec}
                onChange={(next) => setScripts((all) => ({ ...all, [scriptKey]: { scenes: next, loading: false, error: null } }))}
                onRewrite={() => void writeScript(scriptKey, lengthSec)}
                onSkip={() => {
                  setVoice(null);
                  go("music");
                }}
              />
            ))}
          {step === "voice" && (
            <VoiceStep voice={voice} captions={captions} onCaptions={setCaptions} onVoice={setVoice} />
          )}
          {step === "music" && <MusicStep tracks={tracks} value={music} suggestedMood={brief.mood} onChange={setPickedMusic} />}
          {step === "review" && (
            <>
              <StepHeading title="Ready to make it?">Check your choices. You can change any of them before we start.</StepHeading>
              <dl className="divide-y divide-border/60 rounded-xl border border-border/60">
                {(
                  [
                    ["style", "Style", `${styleOption?.name}, ${aspect} (${VIDEO_ASPECTS.find((a) => a.id === aspect)?.hint})`],
                    ["length", "Length", `${lengthSec} seconds`],
                    [
                      "script",
                      "Script",
                      voice === null
                        ? "None"
                        : script.loading
                          ? "Writing your script..."
                          : !scenes.length
                            ? "Still needed for the voice-over"
                            : !scriptReady
                              ? `Too long: about ${Math.round(estimateSeconds(scenes))} seconds spoken`
                              : scenes.map((s) => s.text.trim()).join(" "),
                    ],
                    ["voice", "Voice", voiceName ? `${voiceName}${captions ? ", with captions" : ", no captions"}` : "No voice-over"],
                    ["music", "Music", track ? `${track.title} (${track.mood})` : tracks === null ? "Loading..." : "No music"],
                  ] as const
                ).map(([id, label, text]) => (
                  <div key={id} className="grid grid-cols-[4.5rem_1fr_auto] gap-3 p-3 sm:p-4 text-sm items-start">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className={cn("leading-relaxed", id === "script" && !scriptReady && !script.loading && "text-destructive")}>{text}</dd>
                    <button type="button" onClick={() => go(id)} className="text-primary underline underline-offset-4" aria-label={`Change ${label.toLowerCase()}`}>
                      Change
                    </button>
                  </div>
                ))}
              </dl>
              {premium && account?.logoUrl && (
                <label className="mt-4 flex w-fit cursor-pointer items-center gap-3 text-sm">
                  <input type="checkbox" checked={useLogo} onChange={(e) => setUseLogo(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                  <img src={account.logoUrl} alt="" className="h-8 max-w-24 rounded bg-white object-contain p-1" />
                  Show your logo on the video
                </label>
              )}
              {account && (
                <p className="mt-4 text-sm text-muted-foreground">
                  This uses {videoUnits(lengthSec)} of the {videosLeft} {videosLeft === 1 ? "video" : "videos"} you have left.
                </p>
              )}
              <Turnstile onToken={onToken} />
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 mt-8">
            {index > 0 ? (
              <Button variant="ghost" onClick={() => go(STEPS[index - 1].id)}>
                <ArrowLeft className="w-4 h-4 sm:mr-2" aria-label="Back" /> <span className="hidden sm:inline" aria-hidden>Back</span>
              </Button>
            ) : (
              <span />
            )}
            {step === "review" ? (
              <Button size="lg" onClick={start} disabled={!scriptReady || (turnstileEnabled && !token)}>
                <Clapperboard className="w-4 h-4 mr-2" aria-hidden /> Create video
              </Button>
            ) : (
              <div className="flex gap-2">
                {index < 4 && (
                  <Button variant="ghost" onClick={() => go("review")} disabled={!canLeave}>
                    <span className="sm:hidden">Skip to end</span>
                    <span className="hidden sm:inline">Skip to review</span>
                  </Button>
                )}
                <Button onClick={() => go(STEPS[index + 1].id)} disabled={!canLeave}>
                  Next: {STEPS[index + 1].name} <ArrowRight className="w-4 h-4 ml-2" aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
