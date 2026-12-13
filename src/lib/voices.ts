/** Voice-over voices. Keep ids and order in sync with worker/src/voices.ts. */
export type VoiceGender = "female" | "male";
export type VoiceOption = { id: string; name: string; gender: VoiceGender; description: string };

export const VOICES: VoiceOption[] = [
  { id: "hannah", name: "Hannah", gender: "female", description: "Warm and friendly · US" },
  { id: "bella", name: "Bella", gender: "female", description: "Bright and upbeat · US" },
  { id: "jessica", name: "Jessica", gender: "female", description: "Clear and confident · US" },
  { id: "emma", name: "Emma", gender: "female", description: "Polished · British" },
  { id: "michael", name: "Michael", gender: "male", description: "Friendly and confident · US" },
  { id: "adam", name: "Adam", gender: "male", description: "Deep and assured · US" },
  { id: "leo", name: "Leo", gender: "male", description: "Casual and upbeat · US" },
  { id: "george", name: "George", gender: "male", description: "Warm · British" },
];

export const isVoiceId = (v: unknown): v is string => VOICES.some((x) => x.id === v);

/** Public URL of a voice's short sample, made by the render worker on start. */
export function voiceSampleUrl(id: string): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  return base ? `${base}/storage/v1/object/public/library/voices/${id}.mp3` : null;
}
