"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { UrlInput } from "@/components/UrlInput";
import { MockupPreview, type MockupPreviewHandle } from "@/components/MockupPreview";
import { SnapshotControls } from "@/components/SnapshotControls";
import { ProgressBar } from "@/components/ProgressBar";
import { PaywallDialog } from "@/components/PaywallDialog";
import { VideoMaker } from "@/components/VideoMaker";
import { useToast } from "@/hooks/use-toast";

type Screenshots = { mobile?: string; tablet?: string; laptop?: string; desktop?: string };
type NavigationPage = { url: string; screenshot: string; title?: string };

type CaptureResponse = {
  success: boolean;
  error?: string;
  code?: string;
  url?: string;
  screenshots?: Screenshots;
  metadata?: { title?: string; description?: string } | null;
};

type NavigateResponse = {
  success: boolean;
  error?: string;
  pages?: Array<{ url: string; screenshot: string | null; title?: string }>;
};

async function postJson<T>(path: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({ success: false, error: "Unexpected response" }))) as T;
  return { status: res.status, data };
}

/** The interactive capture tool: URL in, device mockups and page walkthrough out. */
export function MockupTool() {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialUrl = searchParams.get("url") ?? "";
  const autoStarted = useRef(false);
  const mockupPreviewRef = useRef<MockupPreviewHandle>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [siteMetadata, setSiteMetadata] = useState<{ title?: string; description?: string } | null>(null);
  const [screenshots, setScreenshots] = useState<Screenshots>({});
  const [navigationPages, setNavigationPages] = useState<NavigationPage[]>([]);
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(initialUrl ? initialUrl : null);

  const handleSubmit = useCallback(
    async (submittedUrl: string) => {
      setVideoUrl(submittedUrl);
      setIsLoading(true);
      setHasSubmitted(true);
      setProgress(5);
      setStatus("Capturing mobile and desktop layouts...");
      setScreenshots({});
      setSiteMetadata(null);
      setNavigationPages([]);

      try {
        const capture = await postJson<CaptureResponse>("/api/capture", { url: submittedUrl });

        if (capture.status === 401) {
          router.push(`/login?next=${encodeURIComponent(`/?url=${encodeURIComponent(submittedUrl)}`)}`);
          return;
        }
        if (capture.status === 429) {
          setHasSubmitted(false);
          toast({ title: "Daily limit reached", description: capture.data.error, variant: "destructive" });
          return;
        }
        if (capture.status === 402) {
          setHasSubmitted(false);
          setPaywallReason("You've used all your captures this month.");
          return;
        }
        if (!capture.data.success || !capture.data.screenshots) {
          throw new Error(capture.data.error || "Capture failed");
        }

        setScreenshots(capture.data.screenshots);
        if (capture.data.metadata) setSiteMetadata(capture.data.metadata);
        setProgress(45);
        setStatus("Navigating through the site's pages...");

        const nav = await postJson<NavigateResponse>("/api/navigate", { url: capture.data.url ?? submittedUrl, maxPages: 5 });
        const upgradeForPages = nav.status === 402;
        const pages = (nav.data.pages ?? [])
          .filter((p): p is NavigationPage => !!p.screenshot)
          .map((p) => ({ url: p.url, screenshot: p.screenshot, title: p.title }));

        setNavigationPages(pages);
        setProgress(100);
        setStatus("Capture complete!");
        toast({
          title: "Website captured!",
          description:
            pages.length > 1
              ? `Captured ${pages.length} pages. Open "Page Walkthrough" to export each page.`
              : upgradeForPages
                ? "Home page captured. Upgrade to Starter to capture up to 5 pages as a walkthrough."
                : "Click 'Capture Snapshots' to create PNG mockups with device frames.",
        });
      } catch (error) {
        setProgress(0);
        setStatus("Capture failed");
        toast({
          title: "Capture failed",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "destructive",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [router, toast],
  );

  // After signing in from a capture attempt, pick up where the user left off.
  useEffect(() => {
    if (initialUrl && !autoStarted.current) {
      autoStarted.current = true;
      void handleSubmit(initialUrl);
    }
  }, [initialUrl, handleSubmit]);

  const handleCaptureSnapshots = async () => {
    setIsCapturing(true);
    try {
      const snapshots = await mockupPreviewRef.current?.captureSnapshots();
      if (snapshots && Object.keys(snapshots).length > 0) {
        toast({
          title: "Snapshots captured!",
          description: `Captured ${Object.keys(snapshots).length} device mockups as PNG. Click a device to preview or download.`,
        });
      } else {
        toast({ title: "Capture failed", description: "No snapshots were captured. Try again.", variant: "destructive" });
      }
    } catch {
      toast({ title: "Error", description: "Failed to capture snapshots. Please try again.", variant: "destructive" });
    }
    setIsCapturing(false);
  };

  return (
    <>
      <PaywallDialog open={paywallReason !== null} onOpenChange={(open) => !open && setPaywallReason(null)} reason={paywallReason ?? undefined} />

      <section className="mb-12">
        <UrlInput onSubmit={handleSubmit} isLoading={isLoading} initialUrl={initialUrl} />
      </section>

      <AnimatePresence>
        {isLoading && (
          <motion.section
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-12 max-w-2xl mx-auto"
            aria-live="polite"
          >
            <ProgressBar progress={progress} status={status} />
          </motion.section>
        )}
      </AnimatePresence>

      {videoUrl && (
        <VideoMaker
          key={videoUrl}
          url={videoUrl}
          onAuthRequired={() => router.push(`/login?next=${encodeURIComponent(`/?url=${encodeURIComponent(videoUrl)}`)}`)}
          onLimit={(msg) => setPaywallReason(msg)}
        />
      )}

      {hasSubmitted && (
        <div>
          {!isLoading && (
            <section className="mb-12 max-w-2xl mx-auto">
              {siteMetadata?.title && (
                <div className="glass rounded-xl p-4 mb-6 text-center">
                  <h2 className="font-semibold text-lg">{siteMetadata.title}</h2>
                  {siteMetadata.description && (
                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{siteMetadata.description}</p>
                  )}
                  {navigationPages.length > 0 && (
                    <p className="text-xs text-primary mt-2">{navigationPages.length} pages captured</p>
                  )}
                </div>
              )}
              <SnapshotControls isCapturing={isCapturing} onCapture={handleCaptureSnapshots} />
            </section>
          )}

          <section className="mb-16">
            <MockupPreview
              ref={mockupPreviewRef}
              screenshots={screenshots}
              navigationFrames={navigationPages.map((p) => p.screenshot)}
              navigationPages={navigationPages}
              siteUrl={videoUrl ?? undefined}
              isCapturing={isCapturing}
              isLoading={isLoading}
            />
          </section>
        </div>
      )}
    </>
  );
}
