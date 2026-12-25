"use client";

import { useState } from "react";
import { Chip, OptionCard, PlayButton, StepHeading, usePreview } from "@/components/video/shared";
import { VOICES, voiceSampleUrl, type VoiceAccent, type VoiceGender } from "@/lib/voices";

export function VoiceStep({
  voice,
  captions,
  onVoice,
  onCaptions,
}: {
  voice: string | null;
  captions: boolean;
  onVoice: (id: string | null) => void;
  onCaptions: (on: boolean) => void;
}) {
  const preview = usePreview();
  const [gender, setGender] = useState<VoiceGender | null>(null);
  const [accent, setAccent] = useState<VoiceAccent | null>(null);
  const shown = VOICES.filter((v) => (!gender || v.gender === gender) && (!accent || v.accent === accent));

  return (
    <>
      <StepHeading title="Who should say it?">Press play to hear a voice, then pick the one that sounds like your brand.</StepHeading>
      <div className="flex flex-wrap gap-2 mb-4">
        <Chip active={!gender && !accent} onClick={() => (setGender(null), setAccent(null))}>All {VOICES.length} voices</Chip>
        <Chip active={gender === "female"} onClick={() => setGender(gender === "female" ? null : "female")}>Female</Chip>
        <Chip active={gender === "male"} onClick={() => setGender(gender === "male" ? null : "male")}>Male</Chip>
        <Chip active={accent === "US"} onClick={() => setAccent(accent === "US" ? null : "US")}>American</Chip>
        <Chip active={accent === "UK"} onClick={() => setAccent(accent === "UK" ? null : "UK")}>British</Chip>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2" role="radiogroup" aria-label="Voice">
        {shown.map((v) => (
          <OptionCard
            key={v.id}
            name="voice"
            label={`${v.name}, ${v.description}, ${v.accent === "UK" ? "British" : "American"} ${v.gender}`}
            checked={voice === v.id}
            onSelect={() => onVoice(v.id)}
            className="flex items-center gap-3"
          >
            <PlayButton active={preview.playing === v.id} onClick={() => preview.toggle(v.id, voiceSampleUrl(v.id))} label={`Play a sample of ${v.name}`} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-medium">{v.name}</span>
                {v.recommended && <span className="text-xs text-primary">Top pick</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {v.description} · {v.accent === "UK" ? "British" : "American"}
              </div>
            </div>
          </OptionCard>
        ))}
        <OptionCard name="voice" label="No voice-over" checked={voice === null} onSelect={() => onVoice(null)} className="flex items-center min-h-[62px]">
          <div>
            <div className="font-medium text-sm">No voice-over</div>
            <div className="text-xs text-muted-foreground">Music only</div>
          </div>
        </OptionCard>
      </div>
      {voice && (
        <label className="mt-5 flex items-start gap-2.5 text-sm cursor-pointer w-fit">
          <input type="checkbox" checked={captions} onChange={(e) => onCaptions(e.target.checked)} className="mt-0.5 accent-[hsl(var(--primary))]" />
          <span>
            Show captions
            <span className="block text-xs text-muted-foreground">Recommended: most social videos start muted.</span>
          </span>
        </label>
      )}
    </>
  );
}
