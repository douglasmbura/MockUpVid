/** A background music track from the curated library (table music_tracks). */
export type MusicTrack = { id: string; title: string; artist: string; mood: string; durationSec: number; url: string; license: string };

export const isMusicId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,80}$/.test(v);

export const formatDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
