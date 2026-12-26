"use client";

import { OptionCard, PlanBadge, StepHeading } from "@/components/video/shared";
import { VIDEO_ASPECTS, VIDEO_STYLES, type VideoAspect, type VideoStyle, type VideoStyleOption } from "@/lib/videos";

function StyleGrid({
  title,
  badge,
  styles,
  value,
  onChange,
}: {
  title?: string;
  badge?: string;
  styles: VideoStyleOption[];
  value: VideoStyle;
  onChange: (s: VideoStyle) => void;
}) {
  if (!styles.length) return null;
  return (
    <div className="mb-6">
      {title && (
        <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
          {title}
          {badge && <PlanBadge>{badge}</PlanBadge>}
        </h4>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3" role="radiogroup" aria-label={title ?? "Video style"}>
        {styles.map((s) => (
          <OptionCard key={s.id} name="video-style" label={`${s.name}: ${s.description}`} checked={value === s.id} onSelect={() => onChange(s.id)} className="p-2">
            <div
              className="h-24 rounded-lg mb-2 bg-cover bg-center"
              style={s.image ? { backgroundImage: `url(${s.image})` } : { background: s.preview }}
              aria-hidden
            />
            <div className="font-medium text-sm">{s.name}</div>
            <div className="text-xs text-muted-foreground">{s.description}</div>
          </OptionCard>
        ))}
      </div>
    </div>
  );
}

export function StyleStep({
  style,
  aspect,
  premium,
  onStyle,
  onLocked,
  onAspect,
}: {
  style: VideoStyle;
  aspect: VideoAspect;
  /** 3-D styles are included. */
  premium: boolean;
  onStyle: (s: VideoStyle) => void;
  onLocked: () => void;
  onAspect: (a: VideoAspect) => void;
}) {
  const threeD = VIDEO_STYLES.filter((s) => s.group === "3d");
  return (
    <>
      <StepHeading title="How should it look?">Pick a look for your website, then the shape that fits where you&apos;ll post the video.</StepHeading>
      <StyleGrid title={threeD.length ? "3-D devices" : undefined} badge={premium ? undefined : "Premium"} styles={threeD} value={style} onChange={premium ? onStyle : onLocked} />
      <StyleGrid title={threeD.length ? "Classic" : undefined} styles={VIDEO_STYLES.filter((s) => s.group !== "3d")} value={style} onChange={onStyle} />
      <h4 className="text-sm font-medium mb-2">Shape</h4>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Video shape">
        {VIDEO_ASPECTS.map((a) => {
          const [w, h] = a.id.split(":").map(Number);
          return (
            <OptionCard key={a.id} name="video-aspect" label={`${a.label}: ${a.hint}`} checked={aspect === a.id} onSelect={() => onAspect(a.id)} className="flex items-center gap-3">
              <span className="w-9 h-9 flex items-center justify-center" aria-hidden>
                <span className="border-2 border-primary/70 rounded-sm block" style={{ width: (w / Math.max(w, h)) * 34, height: (h / Math.max(w, h)) * 34 }} />
              </span>
              <span>
                <span className="block font-medium text-sm">{a.label}</span>
                <span className="block text-xs text-muted-foreground">{a.hint}</span>
              </span>
            </OptionCard>
          );
        })}
      </div>
    </>
  );
}
