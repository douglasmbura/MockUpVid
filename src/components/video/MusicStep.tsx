"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Chip, OptionCard, PlayButton, StepHeading, usePreview } from "@/components/video/shared";
import { formatDuration, type MusicTrack } from "@/lib/music";

export function MusicStep({
  tracks,
  value,
  suggestedMood,
  onChange,
}: {
  tracks: MusicTrack[] | null;
  value: string | null;
  suggestedMood: string;
  onChange: (id: string | null) => void;
}) {
  const preview = usePreview();
  const [mood, setMood] = useState<string>(suggestedMood);
  const [query, setQuery] = useState("");
  const moods = useMemo(() => ["All", ...Array.from(new Set((tracks ?? []).map((t) => t.mood)))], [tracks]);
  const active = moods.includes(mood) ? mood : "All";
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (tracks ?? []).filter((t) => (q ? `${t.title} ${t.mood}`.toLowerCase().includes(q) : active === "All" || t.mood === active));
  }, [tracks, active, query]);

  return (
    <>
      <StepHeading title="What should play underneath?">
        We picked a track that suits your brand. The music gets quieter by itself whenever the voice speaks.
      </StepHeading>
      {tracks === null ? (
        <p className="text-sm text-muted-foreground">Loading the music library...</p>
      ) : tracks.length === 0 ? (
        <p className="text-sm text-muted-foreground">The music library isn&apos;t available right now. You can carry on without music.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {moods.map((m) => (
              <Chip key={m} active={!query && active === m} onClick={() => (setMood(m), setQuery(""))}>
                {m}
              </Chip>
            ))}
            <div className="relative sm:ml-auto w-full sm:w-48">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" aria-hidden />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tracks" className="h-9 pl-8 text-base md:text-sm" aria-label="Search music" />
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto p-0.5 pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Background music">
            <OptionCard name="music" label="No music" checked={value === null} onSelect={() => onChange(null)} className="flex items-center min-h-[62px]">
              <span className="font-medium text-sm">No music</span>
            </OptionCard>
            {shown.map((t) => (
              <OptionCard key={t.id} name="music" label={`${t.title}, ${t.mood}`} checked={value === t.id} onSelect={() => onChange(t.id)} className="flex items-center gap-3">
                <PlayButton active={preview.playing === t.id} onClick={() => preview.toggle(t.id, t.url)} label={`Play ${t.title}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm truncate">{t.title}</div>
                  <div className="text-xs text-muted-foreground">{t.mood}</div>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">{formatDuration(t.durationSec)}</span>
              </OptionCard>
            ))}
            {shown.length === 0 && <p className="text-sm text-muted-foreground col-span-full py-3">No tracks match &quot;{query}&quot;.</p>}
          </div>
          <p className="text-xs text-muted-foreground mt-3">{tracks.length} tracks by Kevin MacLeod. Public domain, so they&apos;re free to use in ads with no credit needed.</p>
        </>
      )}
    </>
  );
}
