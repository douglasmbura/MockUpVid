"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StepHeading } from "@/components/video/shared";
import { SCENE_LABELS, estimateSeconds, fitsLength, lengthOf, type Scene, type SceneKind, type VideoLength } from "@/lib/plan";
import { cn } from "@/lib/utils";

export type ScriptState = { scenes: Scene[] | null; loading: boolean; error: string | null };

export function ScriptStep({
  script,
  lengthSec,
  onChange,
  onRewrite,
  onSkip,
}: {
  script: ScriptState;
  lengthSec: VideoLength;
  onChange: (scenes: Scene[]) => void;
  onRewrite: () => void;
  onSkip: () => void;
}) {
  const scenes = script.scenes ?? [];
  const seconds = Math.round(estimateSeconds(scenes));
  const fits = fitsLength(scenes, lengthSec);
  const setText = (kind: SceneKind, text: string) => {
    const old = scenes.find((s) => s.kind === kind);
    const next = { ...(old ?? { kind }), text };
    onChange(old ? scenes.map((s) => (s.kind === kind ? next : s)) : [...scenes, next]);
  };

  return (
    <>
      <StepHeading title="What should the voice-over say?">
        We wrote this from what your website says about the business. Change anything you like: the voice reads exactly what&apos;s here.
      </StepHeading>
      {script.loading ? (
        <div className="py-12 text-center" aria-live="polite">
          <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-3" aria-hidden />
          <p className="font-medium">Writing your {lengthSec}-second script...</p>
        </div>
      ) : (
        <>
          {script.error && (
            <p role="alert" className="text-sm text-destructive mb-4">
              {script.error} You can write it yourself below.
            </p>
          )}
          <div className="space-y-4">
            {lengthOf(lengthSec).scenes.map((kind) => {
              const text = scenes.find((s) => s.kind === kind)?.text ?? "";
              return (
                <label key={kind} className="block">
                  <span className="block text-sm font-medium mb-1.5">{SCENE_LABELS[kind]}</span>
                  <textarea
                    value={text}
                    onChange={(e) => setText(kind, e.target.value)}
                    rows={Math.max(2, Math.ceil(text.length / 85))}
                    maxLength={900}
                    className="w-full resize-y [field-sizing:content] rounded-lg border border-input bg-background/60 px-3 py-2 text-base md:text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className={cn("text-sm", fits ? "text-muted-foreground" : "text-destructive")} aria-live="polite">
              {fits
                ? `About ${seconds} of ${lengthSec} seconds spoken.${seconds < lengthSec * 0.75 ? " Music fills the rest." : ""}`
                : `About ${seconds} seconds spoken, too long for ${lengthSec}. Shorten it, or go back and pick a longer video.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" onClick={onSkip}>
                No voice-over, just music
              </Button>
              <Button variant="outline" size="sm" onClick={onRewrite}>
                <RefreshCw className="w-3.5 h-3.5 mr-2" aria-hidden /> Write a new version
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
