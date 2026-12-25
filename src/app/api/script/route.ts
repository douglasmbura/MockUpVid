import { NextResponse } from "next/server";
import { cleanBrief, isVideoLength } from "@/lib/plan";
import { writeScript } from "@/lib/scriptwriter";
import { normalizePublicUrl } from "@/lib/url";
import { jsonError } from "@/lib/api-errors";
import { recentlyUsed } from "@/lib/credits";
import { visitorHash } from "@/lib/guest";

export const runtime = "nodejs";
export const maxDuration = 120;

const PER_HOUR = 30;
const calls = new Map<string, number[]>();

/** Writes the voice-over script for a brief. Only for a website the caller analyzed in the last few hours. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");
  if (!isVideoLength(body?.lengthSec)) return jsonError(400, "Pick one of the listed video lengths.");
  if (!(await recentlyUsed(request, url))) return jsonError(403, "Analyze this website again to write a new script.");

  const visitor = visitorHash(request);
  const recent = (calls.get(visitor) ?? []).filter((t) => t > Date.now() - 3_600_000);
  if (recent.length >= PER_HOUR) return jsonError(429, "That's a lot of rewrites. Edit the script by hand, or try again in an hour.");
  calls.set(visitor, [...recent, Date.now()]);
  if (calls.size > 5000) calls.clear();

  return NextResponse.json({ success: true, scenes: await writeScript(cleanBrief(body?.brief, url), url, body.lengthSec) });
}
