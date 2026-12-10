"use client";

import { useState } from "react";
import { Check, Copy, Download, Film, ImageIcon, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { VideoJob } from "@/lib/videos";

/** Finished video: player, downloads and share link. */
export function VideoResult({ job }: { job: VideoJob }) {
  const [copied, setCopied] = useState(false);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/v/${job.id}` : `/v/${job.id}`;
  const vertical = job.aspect === "9:16";

  const copy = async () => {
    await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4">
      <video
        src={job.outputs.mp4}
        poster={job.outputs.poster}
        controls
        autoPlay
        muted
        loop
        playsInline
        className={vertical ? "mx-auto max-h-[70vh] rounded-xl shadow-2xl" : "w-full rounded-xl shadow-2xl"}
      />
      <div className="flex flex-wrap justify-center gap-2">
        {job.outputs.mp4 && (
          <Button asChild>
            <a href={job.outputs.mp4} download>
              <Download className="w-4 h-4 mr-2" aria-hidden /> MP4
            </a>
          </Button>
        )}
        {job.outputs.gif && (
          <Button asChild variant="outline">
            <a href={job.outputs.gif} download>
              <Film className="w-4 h-4 mr-2" aria-hidden /> GIF
            </a>
          </Button>
        )}
        {job.outputs.poster && (
          <Button asChild variant="outline">
            <a href={job.outputs.poster} download>
              <ImageIcon className="w-4 h-4 mr-2" aria-hidden /> Poster
            </a>
          </Button>
        )}
        <Button variant="outline" onClick={copy}>
          {copied ? <Check className="w-4 h-4 mr-2" aria-hidden /> : <Share2 className="w-4 h-4 mr-2" aria-hidden />}
          {copied ? "Link copied" : "Copy share link"}
        </Button>
      </div>
      {job.outputs.pages && job.outputs.pages.length > 0 && (
        <details className="glass rounded-xl p-4 text-sm">
          <summary className="cursor-pointer font-medium flex items-center gap-2">
            <Copy className="w-4 h-4" aria-hidden /> Full-page PNG screenshots ({job.outputs.pages.length})
          </summary>
          <div className="mt-3 flex flex-wrap gap-3">
            {job.outputs.pages.map((src, i) => (
              <a key={src} href={src} download className="text-primary underline underline-offset-4">
                Page {i + 1} ({src.includes("mobile") ? "mobile" : "desktop"})
              </a>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
