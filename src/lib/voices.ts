/** Voice-over voices. Keep ids and order in sync with worker/src/voices.ts. */
export type VoiceGender = "female" | "male";
export type VoiceAccent = "US" | "UK";
export type VoiceOption = { id: string; name: string; gender: VoiceGender; accent: VoiceAccent; description: string; recommended?: boolean };

export const VOICES: VoiceOption[] = [
  { id: "hannah", name: "Hannah", gender: "female", accent: "US", description: "Warm and friendly", recommended: true },
  { id: "bella", name: "Bella", gender: "female", accent: "US", description: "Bright and upbeat", recommended: true },
  { id: "jessica", name: "Jessica", gender: "female", accent: "US", description: "Clear and confident" },
  { id: "sophie", name: "Sophie", gender: "female", accent: "US", description: "Easygoing" },
  { id: "chloe", name: "Chloe", gender: "female", accent: "US", description: "Youthful and lively" },
  { id: "maya", name: "Maya", gender: "female", accent: "US", description: "Relaxed" },
  { id: "nora", name: "Nora", gender: "female", accent: "US", description: "Crisp and professional" },
  { id: "grace", name: "Grace", gender: "female", accent: "US", description: "Soft and calm" },
  { id: "zoe", name: "Zoe", gender: "female", accent: "US", description: "Modern and direct" },
  { id: "emma", name: "Emma", gender: "female", accent: "UK", description: "Polished", recommended: true },
  { id: "olivia", name: "Olivia", gender: "female", accent: "UK", description: "Gentle storyteller" },
  { id: "amelia", name: "Amelia", gender: "female", accent: "UK", description: "Friendly and light" },
  { id: "michael", name: "Michael", gender: "male", accent: "US", description: "Friendly and confident", recommended: true },
  { id: "adam", name: "Adam", gender: "male", accent: "US", description: "Bold and assured" },
  { id: "leo", name: "Leo", gender: "male", accent: "US", description: "Casual and upbeat" },
  { id: "daniel", name: "Daniel", gender: "male", accent: "US", description: "Trusted guide" },
  { id: "ryan", name: "Ryan", gender: "male", accent: "US", description: "Bright and clear" },
  { id: "marcus", name: "Marcus", gender: "male", accent: "US", description: "Rich and grounded" },
  { id: "ethan", name: "Ethan", gender: "male", accent: "US", description: "Energetic" },
  { id: "david", name: "David", gender: "male", accent: "US", description: "Deep and steady" },
  { id: "george", name: "George", gender: "male", accent: "UK", description: "Warm", recommended: true },
  { id: "oliver", name: "Oliver", gender: "male", accent: "UK", description: "Articulate" },
  { id: "henry", name: "Henry", gender: "male", accent: "UK", description: "Classic and composed" },
  { id: "arthur", name: "Arthur", gender: "male", accent: "UK", description: "Smooth" },
];

export const isVoiceId = (v: unknown): v is string => VOICES.some((x) => x.id === v);

/** Public URL of a voice's short sample, made by the render worker on start. */
export function voiceSampleUrl(id: string): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  return base ? `${base}/storage/v1/object/public/library/voices/${id}.mp3` : null;
}
