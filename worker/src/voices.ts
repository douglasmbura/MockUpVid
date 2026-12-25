/**
 * Voice-over voices. Keep the ids, names and order in sync with src/lib/voices.ts in the web app.
 *
 * Every voice has a built-in Kokoro voice (free, runs inside the worker; "a:0.6+b:0.4" blends two) and a
 * matching studio voice on Google Cloud (Chirp 3 HD). Most also have an ElevenLabs "Infinity" voice; those
 * replaced the ElevenLabs default voices that stop working on December 31, 2026.
 */
export type Voice = { id: string; name: string; gender: "female" | "male"; accent: "US" | "UK"; kokoro: string; google: string; elevenlabs?: string };

export const VOICES: Voice[] = [
  { id: "hannah", name: "Hannah", gender: "female", accent: "US", kokoro: "af_heart", google: "Sulafat", elevenlabs: "QtY3JBOUKEB5xzrRfOKc" }, // Maisie
  { id: "bella", name: "Bella", gender: "female", accent: "US", kokoro: "af_bella", google: "Laomedeia", elevenlabs: "dvbL7qkNGZY1IqPGZAjM" }, // Elowen
  { id: "jessica", name: "Jessica", gender: "female", accent: "US", kokoro: "af_kore", google: "Kore", elevenlabs: "WQP7cQUF5aAS6Axh5yaa" }, // Elara
  { id: "sophie", name: "Sophie", gender: "female", accent: "US", kokoro: "af_sarah", google: "Aoede", elevenlabs: "OZ0L6eISlOejga3XjDFt" }, // Talia
  { id: "chloe", name: "Chloe", gender: "female", accent: "US", kokoro: "af_heart:0.5+af_bella:0.5", google: "Leda", elevenlabs: "g7LVvkPWALzPxOQbF6OE" }, // Jade
  { id: "maya", name: "Maya", gender: "female", accent: "US", kokoro: "af_aoede", google: "Callirrhoe" },
  { id: "nora", name: "Nora", gender: "female", accent: "US", kokoro: "af_nova", google: "Erinome" },
  { id: "grace", name: "Grace", gender: "female", accent: "US", kokoro: "af_heart:0.65+af_nicole:0.35", google: "Achernar" },
  { id: "zoe", name: "Zoe", gender: "female", accent: "US", kokoro: "af_alloy", google: "Zephyr" },
  { id: "emma", name: "Emma", gender: "female", accent: "UK", kokoro: "bf_emma", google: "Gacrux", elevenlabs: "BFd5oBc2DDna33pSi4Gf" }, // Alicia
  { id: "olivia", name: "Olivia", gender: "female", accent: "UK", kokoro: "bf_isabella", google: "Vindemiatrix", elevenlabs: "22N9cF8z0o7y23njdyaY" }, // Florence
  { id: "amelia", name: "Amelia", gender: "female", accent: "UK", kokoro: "bf_emma:0.6+af_heart:0.4", google: "Despina" },
  { id: "michael", name: "Michael", gender: "male", accent: "US", kokoro: "am_michael", google: "Achird", elevenlabs: "l7kNoIfnJKPg7779LI2t" }, // Eddie
  { id: "adam", name: "Adam", gender: "male", accent: "US", kokoro: "am_fenrir", google: "Orus", elevenlabs: "8dEUmyPMdDdK91vboYih" }, // Sawyer
  { id: "leo", name: "Leo", gender: "male", accent: "US", kokoro: "am_puck", google: "Puck", elevenlabs: "7QN34D2r3hCNwbOYIeK0" }, // Warren
  { id: "daniel", name: "Daniel", gender: "male", accent: "US", kokoro: "am_michael:0.6+am_fenrir:0.4", google: "Charon", elevenlabs: "AaOhDHYJ1XLZk74lXhdE" }, // Caleb
  { id: "ryan", name: "Ryan", gender: "male", accent: "US", kokoro: "am_puck:0.6+am_michael:0.4", google: "Sadachbia", elevenlabs: "ktkP7Nsj67dw2zcplQYt" }, // Lawrence
  { id: "marcus", name: "Marcus", gender: "male", accent: "US", kokoro: "am_fenrir:0.65+am_onyx:0.35", google: "Algenib", elevenlabs: "gOupLcAkjEnguROwi4oS" }, // Darian
  { id: "ethan", name: "Ethan", gender: "male", accent: "US", kokoro: "am_puck:0.5+am_fenrir:0.5", google: "Fenrir" },
  { id: "david", name: "David", gender: "male", accent: "US", kokoro: "am_michael:0.65+am_onyx:0.35", google: "Rasalgethi", elevenlabs: "FrS6cKLB1wg4WYgPa9GW" }, // Wyatt
  { id: "george", name: "George", gender: "male", accent: "UK", kokoro: "bm_george", google: "Iapetus", elevenlabs: "6WwXjDDEMyNmFG95zycZ" }, // Eldrin
  { id: "oliver", name: "Oliver", gender: "male", accent: "UK", kokoro: "bm_fable", google: "Umbriel", elevenlabs: "fnYMz3F5gMEDGMWcH1ex" }, // Finley
  { id: "henry", name: "Henry", gender: "male", accent: "UK", kokoro: "bm_george:0.6+bm_lewis:0.4", google: "Schedar" },
  { id: "arthur", name: "Arthur", gender: "male", accent: "UK", kokoro: "bm_george:0.5+am_michael:0.5", google: "Algieba" },
];

export const findVoice = (id: string | null | undefined) => VOICES.find((v) => v.id === id);

export type TtsProvider = "kokoro" | "google" | "elevenlabs";

/** The voice engine in use: a paid one when its key is set, else the free built-in voices. */
export const ttsProvider = (): TtsProvider =>
  process.env.ELEVENLABS_API_KEY?.trim() ? "elevenlabs" : process.env.GOOGLE_TTS_API_KEY?.trim() ? "google" : "kokoro";

/** The engine for one voice: voices without an ElevenLabs match use Google (if set up) or the built-in one. */
export function engineFor(voice: Voice): TtsProvider {
  const p = ttsProvider();
  if (p !== "elevenlabs" || voice.elevenlabs) return p;
  return process.env.GOOGLE_TTS_API_KEY?.trim() ? "google" : "kokoro";
}
