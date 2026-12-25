import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SharedVideo } from "@/components/SharedVideo";
import { getVideoJob } from "@/lib/video-jobs";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const job = await getVideoJob(id);
  if (!job) return { title: "Video not found", robots: { index: false } };
  const name = job.title || host(job.url);
  const title = `${name} website walkthrough video`;
  const description = `A ${job.aspect} walkthrough video of ${host(job.url)}, made with MockupVid.`;
  const pageUrl = `${SITE_URL}/v/${job.id}`;
  return {
    title,
    description,
    alternates: { canonical: `/v/${job.id}` },
    robots: { index: job.status === "done", follow: true },
    openGraph: {
      type: "video.other",
      url: pageUrl,
      title,
      description,
      images: job.outputs.poster ? [{ url: job.outputs.poster }] : undefined,
      videos: job.outputs.mp4 ? [{ url: job.outputs.mp4, type: "video/mp4" }] : undefined,
    },
    twitter: { card: "summary_large_image", title, description, images: job.outputs.poster ? [job.outputs.poster] : undefined },
  };
}

export default async function SharedVideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getVideoJob(id);
  if (!job) notFound();
  const name = job.title || host(job.url);

  const jsonLd =
    job.status === "done" && job.outputs.mp4
      ? {
          "@context": "https://schema.org",
          "@type": "VideoObject",
          name: `${name} website walkthrough`,
          description: `Walkthrough video of ${host(job.url)}`,
          thumbnailUrl: job.outputs.poster,
          contentUrl: job.outputs.mp4,
          uploadDate: job.createdAt,
        }
      : null;

  return (
    <div className="max-w-5xl mx-auto py-6">
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}
      <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-2 text-center">{name}</h1>
      <p className="text-center text-muted-foreground mb-8">
        Walkthrough of{" "}
        <a href={job.url} rel="nofollow noopener" target="_blank" className="text-primary underline underline-offset-4">
          {host(job.url)}
        </a>
      </p>
      <SharedVideo initial={job} />
      <div className="glass rounded-2xl p-6 mt-12 text-center">
        <h2 className="text-xl font-semibold mb-2">Make a video like this for your website</h2>
        <p className="text-muted-foreground mb-4">Paste a URL and get a narrated 1080p promo video in a few minutes. Free.</p>
        <Button asChild size="lg">
          <Link href="/">Create your video</Link>
        </Button>
      </div>
    </div>
  );
}
