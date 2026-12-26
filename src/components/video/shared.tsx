"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/** One shared audio element for previews, so starting a sample stops the one before. */
export function usePreview() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = (key: string, url: string | null) => {
    if (!url) return;
    if (!audio.current) {
      audio.current = new Audio();
      audio.current.onended = () => setPlaying(null);
      audio.current.onerror = () => setPlaying(null);
    }
    const a = audio.current;
    if (playing === key) {
      a.pause();
      setPlaying(null);
      return;
    }
    a.src = url;
    a.currentTime = 0;
    a.volume = 0.8;
    void a.play().catch(() => setPlaying(null));
    setPlaying(key);
  };
  return { playing, toggle };
}

export function PlayButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="relative z-10 shrink-0 w-9 h-9 rounded-full border border-border/60 flex items-center justify-center hover:border-primary hover:text-primary transition-colors"
    >
      {active ? <Pause className="w-3.5 h-3.5" aria-hidden /> : <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden />}
    </button>
  );
}

/** A selectable card: a real radio input covers it, so keyboard and screen readers work as usual. */
export function OptionCard({
  name,
  label,
  checked,
  onSelect,
  className,
  children,
}: {
  name: string;
  label: string;
  checked: boolean;
  onSelect: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative rounded-xl border p-3 text-left transition-colors focus-within:ring-2 focus-within:ring-ring",
        checked ? "border-primary bg-primary/10" : "border-border/60 hover:border-primary/50",
        className,
      )}
    >
      <input type="radio" name={name} aria-label={label} checked={checked} onChange={onSelect} className="absolute inset-0 z-[1] h-full w-full cursor-pointer opacity-0" />
      {children}
    </div>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn("rounded-full border px-3 py-1.5 text-xs transition-colors", active ? "border-primary bg-primary/15" : "border-border/60 text-muted-foreground hover:text-foreground")}
    >
      {children}
    </button>
  );
}

export function StepHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground mt-1 max-w-2xl">{children}</p>
    </div>
  );
}

/** Marks an option that needs a paid plan. */
export function PlanBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-primary/50 px-2 py-0.5 text-xs font-normal text-primary">
      <Lock className="w-3 h-3" aria-hidden />
      {children}
    </span>
  );
}
