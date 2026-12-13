"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Music, Pause, Play, Search, Subtitles, VolumeX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { VOICES, voiceSampleUrl, type VoiceGender } from "@/lib/voices";
import { formatDuration, type MusicTrack } from "@/lib/music";

/** One shared audio element for previews, so starting a sample stops the one before. */
function usePreview() {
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

function PlayButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      className="shrink-0 w-8 h-8 rounded-full border border-border/60 flex items-center justify-center hover:border-primary hover:text-primary transition-colors"
    >
      {active ? <Pause className="w-3.5 h-3.5" aria-hidden /> : <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden />}
    </button>
  );
}

const optionClass = (selected: boolean) =>
  cn(
    "rounded-xl border p-2.5 text-left transition-all flex items-center gap-2.5",
    selected ? "border-primary shadow-[0_0_0_1px_hsl(var(--primary))] bg-primary/5" : "border-border/60 hover:border-primary/50",
  );

export type AudioChoice = { voice: string | null; music: string | null; captions: boolean };

/** Voice-over voice, captions and background music pickers for the video maker. */
export function AudioOptions({ value, onChange }: { value: AudioChoice; onChange: (v: AudioChoice) => void }) {
  const preview = usePreview();
  const [tracks, setTracks] = useState<MusicTrack[] | null>(null);
  const [mood, setMood] = useState<string>("All");
  const [query, setQuery] = useState("");
  const picked = useRef(false);

  useEffect(() => {
    let stop = false;
    fetch("/api/music")
      .then((r) => (r.ok ? r.json() : { tracks: [] }))
      .then((d: { tracks: MusicTrack[] }) => !stop && setTracks(d.tracks ?? []))
      .catch(() => !stop && setTracks([]));
    return () => {
      stop = true;
    };
  }, []);

  // Start with a music track picked, unless the user already chose.
  useEffect(() => {
    if (picked.current || !tracks?.length || value.music) return;
    picked.current = true;
    onChange({ ...value, music: tracks[0].id });
  }, [tracks, value, onChange]);

  const moods = useMemo(() => ["All", ...Array.from(new Set((tracks ?? []).map((t) => t.mood)))], [tracks]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (tracks ?? []).filter((t) => (mood === "All" || t.mood === mood) && (!q || t.title.toLowerCase().includes(q) || t.mood.toLowerCase().includes(q)));
  }, [tracks, mood, query]);
  const set = (patch: Partial<AudioChoice>) => {
    picked.current = true;
    onChange({ ...value, ...patch });
  };

  const voiceGroup = (gender: VoiceGender) => VOICES.filter((v) => v.gender === gender);

  return (
    <div className="space-y-6 mb-5">
      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Mic className="w-4 h-4 text-primary" aria-hidden /> Voice-over
          </h3>
          <button
            type="button"
            onClick={() => set({ voice: null })}
            className={cn("text-xs rounded-full border px-3 py-1", value.voice === null ? "border-primary bg-primary/15" : "border-border/60 text-muted-foreground hover:text-foreground")}
            aria-pressed={value.voice === null}
          >
            <VolumeX className="inline w-3 h-3 mr-1" aria-hidden /> No voice-over
          </button>
        </div>
        <p className="text-xs text-muted-foreground mb-3">
          We read your website, write a short promotional script from what it says, and a natural-sounding AI voice narrates it.
        </p>
        {(["female", "male"] as const).map((g) => (
          <div key={g} className="mb-2">
            <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1.5">{g === "female" ? "Female voices" : "Male voices"}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2" role="radiogroup" aria-label={`${g} voices`}>
              {voiceGroup(g).map((v) => (
                <div
                  key={v.id}
                  role="radio"
                  tabIndex={0}
                  aria-checked={value.voice === v.id}
                  onClick={() => set({ voice: v.id })}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), set({ voice: v.id }))}
                  className={cn(optionClass(value.voice === v.id), "cursor-pointer")}
                >
                  <PlayButton active={preview.playing === `v:${v.id}`} onClick={() => preview.toggle(`v:${v.id}`, voiceSampleUrl(v.id))} label={`Play a sample of ${v.name}`} />
                  <div className="min-w-0">
                    <div className="font-medium text-sm">{v.name}</div>
                    <div className="text-xs text-muted-foreground truncate">{v.description}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        {value.voice && (
          <label className="mt-2 inline-flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={value.captions} onChange={(e) => set({ captions: e.target.checked })} className="accent-[hsl(var(--primary))]" />
            <Subtitles className="w-4 h-4 text-muted-foreground" aria-hidden /> Show captions (most social videos autoplay muted)
          </label>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Music className="w-4 h-4 text-primary" aria-hidden /> Background music
          </h3>
          <button
            type="button"
            onClick={() => set({ music: null })}
            className={cn("text-xs rounded-full border px-3 py-1", value.music === null ? "border-primary bg-primary/15" : "border-border/60 text-muted-foreground hover:text-foreground")}
            aria-pressed={value.music === null}
          >
            <VolumeX className="inline w-3 h-3 mr-1" aria-hidden /> No music
          </button>
        </div>
        {tracks === null ? (
          <p className="text-sm text-muted-foreground">Loading the music library...</p>
        ) : tracks.length === 0 ? (
          <p className="text-sm text-muted-foreground">The music library is still being set up. Try again in a few minutes.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              {moods.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className={cn("rounded-full border px-3 py-1 text-xs", mood === m ? "border-primary bg-primary/15" : "border-border/60 text-muted-foreground hover:text-foreground")}
                >
                  {m}
                </button>
              ))}
              <div className="relative ml-auto w-full sm:w-48">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" aria-hidden />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tracks" className="h-8 pl-8 text-sm" aria-label="Search music" />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Background music">
              {shown.map((t) => (
                <div
                  key={t.id}
                  role="radio"
                  tabIndex={0}
                  aria-checked={value.music === t.id}
                  onClick={() => set({ music: t.id })}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), set({ music: t.id }))}
                  className={cn(optionClass(value.music === t.id), "cursor-pointer")}
                >
                  <PlayButton active={preview.playing === `m:${t.id}`} onClick={() => preview.toggle(`m:${t.id}`, t.url)} label={`Play ${t.title}`} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm truncate">{t.title}</div>
                    <div className="text-xs text-muted-foreground">{t.mood}</div>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatDuration(t.durationSec)}</span>
                </div>
              ))}
              {shown.length === 0 && <p className="text-sm text-muted-foreground col-span-full">No tracks match.</p>}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {tracks.length} tracks by Kevin MacLeod, public domain (CC0): free for commercial use, no credit needed. The music dips automatically under the voice.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
