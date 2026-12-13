import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MusicTrack } from "@/lib/music";

export const runtime = "nodejs";
export const revalidate = 600;

/** The background music library (filled by the render worker from worker/music/catalog.json). */
export async function GET() {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("music_tracks")
    .select("id, title, artist, mood, duration_sec, url, license")
    .eq("enabled", true)
    .order("sort", { ascending: true });
  if (error) return NextResponse.json({ tracks: [] as MusicTrack[] }, { headers: { "Cache-Control": "no-store" } });
  const tracks: MusicTrack[] = (data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    mood: t.mood,
    durationSec: Number(t.duration_sec),
    url: t.url,
    license: t.license,
  }));
  return NextResponse.json({ tracks }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}
