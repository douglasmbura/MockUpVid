import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { VideoJob } from "@/lib/videos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public view of a render job (no visitor or user identifiers). */
export async function getVideoJob(id: string): Promise<VideoJob | null> {
  if (!UUID.test(id)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("render_jobs")
    // Everything, because `priority` only exists once the pricing migration has run.
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!data || !data.is_public) return null;

  let queuePosition: number | undefined;
  if (data.status === "queued") {
    const ahead = admin.from("render_jobs").select("id", { count: "exact", head: true }).eq("status", "queued");
    const { count } = await (data.priority === undefined
      ? ahead.lt("created_at", data.created_at)
      : ahead.or(`priority.gt.${data.priority},and(priority.eq.${data.priority},created_at.lt."${data.created_at}")`));
    queuePosition = (count ?? 0) + 1;
  }

  return {
    id: data.id,
    url: data.url,
    style: data.style as VideoJob["style"],
    aspect: data.aspect as VideoJob["aspect"],
    status: data.status as VideoJob["status"],
    progress: data.progress,
    stage: data.stage,
    error: data.error,
    title: data.title,
    outputs: (data.outputs ?? {}) as VideoJob["outputs"],
    watermark: data.watermark,
    voice: data.voice ?? null,
    music: data.music ?? null,
    queuePosition,
    createdAt: data.created_at,
  };
}
