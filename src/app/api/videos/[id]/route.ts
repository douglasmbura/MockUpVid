import { NextResponse } from "next/server";
import { getVideoJob } from "@/lib/video-jobs";
import { jsonError } from "@/lib/api-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Status of a render job, polled by the app for live progress. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getVideoJob(id);
  if (!job) return jsonError(404, "Video not found.");
  return NextResponse.json(job, { headers: { "Cache-Control": "no-store" } });
}
