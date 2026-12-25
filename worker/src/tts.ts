import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ffmpeg, mediaDuration } from "./media.js";
import { engineFor, type Voice } from "./voices.js";

export type SpokenLine = { text: string; file: string; seconds: number };

const PYTHON = () => process.env.KOKORO_PYTHON || "python3";
const SCRIPT = fileURLToPath(new URL("../tts/kokoro_tts.py", import.meta.url));

const TLDS = "com|org|net|io|ai|app|dev|co|uk|us|me|so|xyz|tech|site|store|shop|info|biz|gg|tv|fm|ly|to";

/** What the voice should say for a caption line: "example.com" becomes "example dot com", symbols go. */
export function speakable(text: string): string {
  return text
    .replace(/[®™©]/g, "")
    .replace(/https?:\/\//g, "")
    .replace(new RegExp(`\\b([a-z0-9-]+(?:\\.[a-z0-9-]+)*)\\.(${TLDS})\\b`, "gi"), (m) => m.replace(/^www\./i, "").split(".").join(" dot "))
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Runs Kokoro once for a batch of lines (the model loads once per batch). */
function kokoro(items: Array<{ text: string; voice: string; lang: string; out: string }>, speed: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(PYTHON(), [SCRIPT], { stdio: ["pipe", "pipe", "pipe"] });
    let err = "";
    proc.stderr.on("data", (d) => (err += d));
    proc.stdout.on("data", () => undefined);
    proc.on("error", (e) => reject(new Error(`Voice engine could not start: ${e.message}`)));
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Voice engine failed: ${err.slice(-400)}`))));
    proc.stdin.end(JSON.stringify({ items, speed }));
  });
}

async function elevenlabs(text: string, voiceId: string, out: string, context: { previous?: string; next?: string }) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim(), "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
      previous_text: context.previous,
      next_text: context.next,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  await writeFile(out, Buffer.from(await res.arrayBuffer()));
}

/** Google Cloud Text-to-Speech, Chirp 3 HD voices. Returns a WAV. */
async function google(text: string, voice: Voice, out: string, speed: number) {
  const locale = voice.accent === "UK" ? "en-GB" : "en-US";
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { "x-goog-api-key": process.env.GOOGLE_TTS_API_KEY!.trim(), "Content-Type": "application/json" },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: locale, name: `${locale}-Chirp3-HD-${voice.google}` },
      audioConfig: { audioEncoding: "LINEAR16", speakingRate: speed },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Google TTS ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const { audioContent } = (await res.json()) as { audioContent?: string };
  if (!audioContent) throw new Error("Google TTS returned no audio");
  await writeFile(out, Buffer.from(audioContent, "base64"));
}

/** Evens out loudness so every line (and every voice) sits at the same level over the music. */
async function level(input: string, out: string) {
  await ffmpeg(["-y", "-i", input, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", out]);
}

/**
 * Speaks each line with the chosen voice and returns WAV files with their lengths. Uses ElevenLabs or
 * Google Cloud when their key is set, falling back to the built-in Kokoro voice if a call fails.
 * `speed` above 1 talks faster (ElevenLabs always speaks at its natural pace).
 */
export async function speak(lines: string[], voice: Voice, dir: string, prefix = "vo", speed = 1): Promise<SpokenLine[]> {
  const raw = lines.map((_, i) => join(dir, `${prefix}-${i}-raw`));
  const said = lines.map(speakable);
  const pace = speed * (Number(process.env.VOICE_SPEED) || 1);
  const engine = engineFor(voice);
  let ext: "wav" | "mp3" | null = null;
  try {
    if (engine === "elevenlabs") {
      for (let i = 0; i < lines.length; i++) {
        await elevenlabs(said[i], voice.elevenlabs!, `${raw[i]}.mp3`, { previous: said[i - 1], next: said[i + 1] });
      }
      ext = "mp3";
    } else if (engine === "google") {
      for (let i = 0; i < lines.length; i++) await google(said[i], voice, `${raw[i]}.wav`, pace);
      ext = "wav";
    }
  } catch (err) {
    console.warn(`${engine} voice failed, using the built-in voice:`, err instanceof Error ? err.message : err);
  }
  if (!ext) {
    const lang = voice.accent === "UK" ? "en-gb" : "en-us";
    await kokoro(said.map((text, i) => ({ text, voice: voice.kokoro, lang, out: `${raw[i]}.wav` })), pace);
    ext = "wav";
  }

  return Promise.all(
    lines.map(async (text, i) => {
      const file = join(dir, `${prefix}-${i}.wav`);
      await level(`${raw[i]}.${ext}`, file);
      return { text, file, seconds: await mediaDuration(file) };
    }),
  );
}
