"use client";

import { OptionCard, PlanBadge, StepHeading } from "@/components/video/shared";
import { DEFAULT_LENGTH, VIDEO_LENGTHS, type VideoLength } from "@/lib/plan";
import { FREE_LENGTH } from "@/lib/plans";

export function LengthStep({
  value,
  allLengths,
  onChange,
  onLocked,
}: {
  value: VideoLength;
  allLengths: boolean;
  onChange: (v: VideoLength) => void;
  onLocked: (v: VideoLength) => void;
}) {
  return (
    <>
      <StepHeading title="How long should it be?">
        30 seconds suits most businesses: long enough to explain what you do, short enough to watch to the end.
      </StepHeading>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Video length">
        {VIDEO_LENGTHS.map((l) => (
          <OptionCard key={l.sec} name="video-length" label={`${l.sec} seconds, ${l.name}: ${l.hint}`} checked={value === l.sec} onSelect={() => (allLengths || l.sec === FREE_LENGTH ? onChange : onLocked)(l.sec)} className="p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-semibold tabular-nums">{l.sec} sec</span>
              {!allLengths && l.sec !== FREE_LENGTH ? (
                <PlanBadge>Paid plans</PlanBadge>
              ) : (
                allLengths && l.sec === DEFAULT_LENGTH && <span className="text-xs text-primary">Recommended</span>
              )}
            </div>
            <div className="font-medium text-sm mt-2">{l.name}</div>
            <div className="text-xs text-muted-foreground mt-1">{l.hint}</div>
            <div className="text-xs text-muted-foreground mt-2">Shows up to {l.pages} pages</div>
          </OptionCard>
        ))}
      </div>
    </>
  );
}
