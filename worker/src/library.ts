import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ffmpeg, mediaDuration } from "./media.js";
import { speak } from "./tts.js";
import { VOICES, ttsProvider } from "./voices.js";

export const LIBRARY_BUCKET = process.env.LIBRARY_BUCKET || "library";
const MAX_TRACK_SEC = 240;
const MAX_DOWNLOAD_BYTES = 60 * 1024 * 1024;

type CatalogTrack = { id: string; title: string; mood: string; file: string };
type Catalog = { artist: string; license: string; sourceBase: string; tracks: CatalogTrack[] };

export async function loadCatalog(): Promise<Catalog> {
  return JSON.parse(await readFile(new URL("../music/catalog.json", import.meta.url), "utf8")) as Catalog;
}

async function download(url: string, out: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { "User-Agent": "MockupVid-music-import/1.0" } });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const len = Number(res.headers.get("content-length") || 0);
  if (len > MAX_DOWNLOAD_BYTES) throw new Error(`file too large (${len} bytes)`);
  await writeFile(out, Buffer.from(await res.arrayBuffer()));
}

/**
 * Levels a track to -18 LUFS (so every track sits at the same volume under the voice), caps it at
 * 4 minutes with a 3 s fade, and encodes a 160 kbps MP3.
 */
export async function prepareTrack(input: string, out: string): Promise<number> {
  const full = await mediaDuration(input);
  const len = Math.min(full, MAX_TRACK_SEC);
  const filters = ["loudnorm=I=-18:TP=-1.5:LRA=11"];
  if (full > MAX_TRACK_SEC) filters.push(`volume='if(gt(t,${len - 3}),max(0,(${len}-t)/3),1)':eval=frame`);
  await ffmpeg(["-y", "-i", input, "-t", String(len), "-af", filters.join(","), "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "160k", out]);
  return mediaDuration(out);
}

/**
 * Brings the music_tracks table and the library bucket in line with music/catalog.json:
 * imports tracks that aren't there yet (once; later starts skip them) and hides removed ones.
 */
export async function syncMusic(supabase: SupabaseClient, log = console.log): Promise<void> {
  const catalog = await loadCatalog();
  const base = (process.env.MUSIC_SOURCE_BASE || catalog.sourceBase).replace(/\/?$/, "/");
  const existing = await supabase.from("music_tracks").select("id");
  if (existing.error) {
    log(`Music library skipped: ${existing.error.message} (run supabase/migrations/20261213120000_voiceover_music.sql).`);
    return;
  }
  const have = new Set((existing.data ?? []).map((r) => r.id as string));
  const ids = catalog.tracks.map((t) => t.id);
  const stale = [...have].filter((id) => !ids.includes(id));
  if (stale.length) await supabase.from("music_tracks").update({ enabled: false }).in("id", stale);

  const missing = catalog.tracks.map((t, sort) => ({ ...t, sort })).filter((t) => !have.has(t.id));
  if (!missing.length) return;
  log(`Importing ${missing.length} music track(s) into the library...`);
  const dir = await mkdtemp(join(tmpdir(), "mv-music-import-"));
  let ok = 0;
  try {
    for (const t of missing) {
      const src = join(dir, `${t.id}-src.mp3`);
      const out = join(dir, `${t.id}.mp3`);
      try {
        const sourceUrl = base + t.file.split("/").map(encodeURIComponent).join("/");
        await download(sourceUrl, src);
        const seconds = await prepareTrack(src, out);
        const path = `music/${t.id}.mp3`;
        const up = await supabase.storage
          .from(LIBRARY_BUCKET)
          .upload(path, await readFile(out), { contentType: "audio/mpeg", upsert: true, cacheControl: "31536000" });
        if (up.error) throw new Error(`upload: ${up.error.message}`);
        const url = supabase.storage.from(LIBRARY_BUCKET).getPublicUrl(path).data.publicUrl;
        const row = await supabase.from("music_tracks").upsert({
          id: t.id,
          title: t.title,
          artist: catalog.artist,
          mood: t.mood,
          duration_sec: Math.round(seconds * 10) / 10,
          url,
          license: catalog.license,
          source_url: sourceUrl,
          sort: t.sort,
          enabled: true,
        });
        if (row.error) throw new Error(`save: ${row.error.message}`);
        ok++;
      } catch (err) {
        log(`  music "${t.title}" not imported: ${err instanceof Error ? err.message : err}`);
      } finally {
        await rm(src, { force: true });
        await rm(out, { force: true });
      }
      await new Promise((r) => setTimeout(r, 400)); // be gentle with the source server
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  log(`Music library: imported ${ok} of ${missing.length} track(s).`);
}

const SAMPLE_VERSION = 1;

/** Makes a short MP3 sample of every voice for the voice picker, again whenever the voice engine changes. */
export async function syncVoiceSamples(supabase: SupabaseClient, log = console.log): Promise<void> {
  const provider = ttsProvider();
  const manifestPath = "voices/manifest.json";
  const current = await supabase.storage.from(LIBRARY_BUCKET).download(manifestPath);
  if (current.data) {
    const m = JSON.parse(await current.data.text().catch(() => "{}")) as { provider?: string; version?: number };
    if (m.provider === provider && m.version === SAMPLE_VERSION) return;
  }
  log(`Making voice samples (${provider})...`);
  const dir = await mkdtemp(join(tmpdir(), "mv-voices-"));
  try {
    for (const v of VOICES) {
      const [line] = await speak([`Hi, I'm ${v.name}. I'll walk your visitors through your website, and tell them why it's worth their time.`], v, dir, v.id);
      const mp3 = join(dir, `${v.id}.mp3`);
      await ffmpeg(["-y", "-i", line.file, "-c:a", "libmp3lame", "-b:a", "96k", mp3]);
      const up = await supabase.storage
        .from(LIBRARY_BUCKET)
        .upload(`voices/${v.id}.mp3`, await readFile(mp3), { contentType: "audio/mpeg", upsert: true, cacheControl: "3600" });
      if (up.error) throw new Error(`upload: ${up.error.message}`);
    }
    await supabase.storage
      .from(LIBRARY_BUCKET)
      .upload(manifestPath, JSON.stringify({ provider, version: SAMPLE_VERSION }), { contentType: "application/json", upsert: true, cacheControl: "60" });
    log("Voice samples ready.");
  } catch (err) {
    log(`Voice samples not made: ${err instanceof Error ? err.message : err}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const CACHE = join(tmpdir(), "mv-music-cache");

/** Copies a library track into the job folder (cached on disk between jobs). */
export async function fetchTrack(supabase: SupabaseClient, id: string, jobDir: string): Promise<{ file: string; seconds: number } | null> {
  const { data } = await supabase.from("music_tracks").select("url, duration_sec").eq("id", id).eq("enabled", true).maybeSingle();
  if (!data) return null;
  await mkdir(CACHE, { recursive: true });
  const cached = join(CACHE, `${id.replace(/[^a-z0-9-]/g, "")}.mp3`);
  const hit = await stat(cached).then((s) => s.size > 0).catch(() => false);
  if (!hit) await download(data.url as string, cached);
  const file = join(jobDir, "music.mp3");
  await copyFile(cached, file);
  return { file, seconds: Number(data.duration_sec) || (await mediaDuration(file)) };
}
