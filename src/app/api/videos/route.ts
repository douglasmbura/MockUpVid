import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isBlockedUrl, normalizePublicUrl } from "@/lib/url";
import { jsonError } from "@/lib/api-errors";
import { chargeVideo } from "@/lib/credits";
import { verifyTurnstile } from "@/lib/turnstile";
import { isVideoAspect, isVideoStyle } from "@/lib/videos";
import { isVoiceId } from "@/lib/voices";
import { isMusicId } from "@/lib/music";
import { DEFAULT_LENGTH, cleanScenes, fitsLength, isVideoLength, samePublicSite, tourPages, type VideoPlan } from "@/lib/plan";

export const runtime = "nodejs";

const MAX_ACTIVE_PER_VISITOR = 2;
const MAX_QUEUE = Number(process.env.MAX_RENDER_QUEUE) || 40;
const ACTIVE = ["queued", "capturing", "rendering", "uploading"];

/** Queues a walkthrough video for the render worker. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");
  if (isBlockedUrl(url)) return jsonError(403, "This website can't be captured.");
  const style = isVideoStyle(body?.style) ? body.style : "aurora";
  const aspect = isVideoAspect(body?.aspect) ? body.aspect : "16:9";
  const voice = body?.voice == null || body.voice === "" ? null : isVoiceId(body.voice) ? body.voice : undefined;
  if (voice === undefined) return jsonError(400, "Pick one of the listed voices.");
  const music = body?.music == null || body.music === "" ? null : isMusicId(body.music) ? body.music : undefined;
  if (music === undefined) return jsonError(400, "Pick a track from the music library.");
  const captions = !!voice && body?.captions !== false;

  const lengthSec = isVideoLength(body?.lengthSec) ? body.lengthSec : DEFAULT_LENGTH;
  const scenes = voice ? cleanScenes(body?.scenes, url) : [];
  if (voice && !scenes.length) return jsonError(400, "The voice-over needs a script. Write one, or turn the voice-over off.");
  if (!fitsLength(scenes, lengthSec)) return jsonError(400, `The script is too long for a ${lengthSec}-second video. Shorten it or pick a longer video.`);
  const keyPages = (Array.isArray(body?.pages) ? body.pages.slice(0, 5) : []).flatMap((p: unknown) => samePublicSite(p, url) ?? []);
  const name = typeof body?.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  const script: VideoPlan = { ...(name ? { name } : {}), lengthSec, scenes, pages: tourPages(scenes, keyPages, lengthSec) };

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!(await verifyTurnstile(body?.turnstileToken, ip))) {
    return jsonError(403, "Please complete the human check and try again.", { code: "turnstile" });
  }

  const admin = createAdminClient();
  if (music) {
    const { data: track } = await admin.from("music_tracks").select("id").eq("id", music).eq("enabled", true).maybeSingle();
    if (!track) return jsonError(400, "That music track isn't available. Pick another one.");
  }

  // Keep the queue bounded so a burst can't run up compute costs.
  const { count: queued } = await admin.from("render_jobs").select("id", { count: "exact", head: true }).eq("status", "queued");
  if ((queued ?? 0) >= MAX_QUEUE) return jsonError(503, "We're rendering a lot of videos right now. Please try again in a few minutes.");

  const charged = await chargeVideo(request, url, { lengthSec, style });
  if ("response" in charged) return charged.response;
  const { credit } = charged;

  const mine = credit.userId
    ? admin.from("render_jobs").select("id", { count: "exact", head: true }).eq("user_id", credit.userId)
    : admin.from("render_jobs").select("id", { count: "exact", head: true }).eq("visitor_hash", credit.visitor);
  const { count: active } = await mine.in("status", ACTIVE);
  if ((active ?? 0) >= MAX_ACTIVE_PER_VISITOR) {
    await credit.refund();
    return jsonError(429, "You already have videos rendering. Please wait for them to finish.");
  }

  // Only sent for signed-in users, so guest mode keeps working before the pricing migration is run.
  const planFields = credit.userId
    ? { priority: credit.premium ? 10 : 0, logo_url: credit.premium && body?.logo !== false ? credit.logoUrl : null, usage_event_id: credit.eventId }
    : {};
  const { data, error } = await admin
    .from("render_jobs")
    .insert({ url, style, aspect, watermark: credit.watermark, voice, music, captions, script, user_id: credit.userId, visitor_hash: credit.visitor, ...planFields })
    .select("id")
    .single();
  if (error || !data) {
    console.error("render job insert failed", error);
    await credit.refund();
    return jsonError(500, "Could not start your video. Please try again.");
  }
  return NextResponse.json({ success: true, id: data.id });
}
