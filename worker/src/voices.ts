/**
 * Voice-over voices. Keep the ids, names and order in sync with src/lib/voices.ts in the web app.
 *
 * Each voice has a built-in Kokoro voice (free, runs inside the worker) and a matching ElevenLabs
 * default voice that is used instead when ELEVENLABS_API_KEY is set.
 */
export type Voice = { id: string; name: string; gender: "female" | "male"; kokoro: string; elevenlabs: string };

export const VOICES: Voice[] = [
  { id: "hannah", name: "Hannah", gender: "female", kokoro: "af_heart", elevenlabs: "XrExE9yKIg1WjnnlVkGX" }, // Matilda
  { id: "bella", name: "Bella", gender: "female", kokoro: "af_bella", elevenlabs: "FGY2WhTYpPnrIDTdsKH5" }, // Laura
  { id: "jessica", name: "Jessica", gender: "female", kokoro: "af_kore", elevenlabs: "cgSgspJ2msm6clMCkdW9" }, // Jessica
  { id: "emma", name: "Emma", gender: "female", kokoro: "bf_emma", elevenlabs: "Xb7hH8MSUJpSbSDYk0k2" }, // Alice
  { id: "michael", name: "Michael", gender: "male", kokoro: "am_michael", elevenlabs: "cjVigY5qzO86Huf0OWal" }, // Eric
  { id: "adam", name: "Adam", gender: "male", kokoro: "am_fenrir", elevenlabs: "nPczCjzI2devNBz1zQrb" }, // Brian
  { id: "leo", name: "Leo", gender: "male", kokoro: "am_puck", elevenlabs: "iP95p4xoKVk53GoZ742B" }, // Chris
  { id: "george", name: "George", gender: "male", kokoro: "bm_george", elevenlabs: "JBFqnCBsd6RMkjVDRZzb" }, // George
];

export const findVoice = (id: string | null | undefined) => VOICES.find((v) => v.id === id);

export type TtsProvider = "kokoro" | "elevenlabs";

export const ttsProvider = (): TtsProvider => (process.env.ELEVENLABS_API_KEY?.trim() ? "elevenlabs" : "kokoro");
