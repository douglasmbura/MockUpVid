import { NextResponse } from "next/server";
import { analyzeSite } from "@/lib/analyze";
import { isBlockedUrl, normalizePublicUrl } from "@/lib/url";
import { jsonError } from "@/lib/api-errors";
import { chargeAnalysis } from "@/lib/credits";

export const runtime = "nodejs";
export const maxDuration = 180;

/**
 * Reads a website and returns a brief of what the business is about.
 * Free for signed-in users with something left to make, up to a daily limit. For guests it uses one
 * capture, which also covers the first screenshots or video made from it.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");
  if (isBlockedUrl(url)) return jsonError(403, "This website can't be captured.");

  const charged = await chargeAnalysis(request, url);
  if ("response" in charged) return charged.response;
  try {
    return NextResponse.json({ success: true, url, ...(await analyzeSite(url)) });
  } catch (err) {
    console.error("analyze failed", url, err);
    await charged.credit.refund();
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return jsonError(502, timedOut ? "That website took too long to answer. Please try again." : `We couldn't read that website: ${err instanceof Error ? err.message : "please try again."}`);
  }
}
