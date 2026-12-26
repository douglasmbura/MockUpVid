import { NextResponse } from "next/server";
import { captureDevices } from "@/lib/firecrawl";
import { isBlockedUrl, normalizePublicUrl } from "@/lib/url";
import { jsonError } from "@/lib/api-errors";
import { chargeScreenshots } from "@/lib/credits";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Captures device screenshots for a URL.
 * Sign-in on: requires a user and uses one of their screenshots. Sign-in off: guest daily limits.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const url = normalizePublicUrl(body?.url);
  if (!url) return jsonError(400, "Enter a valid public website URL.");
  if (isBlockedUrl(url)) return jsonError(403, "This website can't be captured.");

  const charged = await chargeScreenshots(request, url);
  if ("response" in charged) return charged.response;
  const { credit } = charged;

  // A failed capture shouldn't count against any limit.
  try {
    const result = await captureDevices(url);
    if (!Object.keys(result.screenshots).length) {
      await credit.refund();
      const detail = Object.values(result.errors ?? {})[0];
      console.error("capture returned no screenshots", url, result.errors);
      return jsonError(502, detail ? `Capture failed: ${detail}` : "We couldn't load that website. Check the URL and try again.");
    }
    return NextResponse.json({ success: true, url, ...result, watermark: credit.watermark });
  } catch (err) {
    console.error("capture failed", err);
    await credit.refund();
    return jsonError(500, `Capture failed: ${err instanceof Error ? err.message : "please try again."}`);
  }
}
