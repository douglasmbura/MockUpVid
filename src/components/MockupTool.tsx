"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Clapperboard } from "lucide-react";
import { UrlInput } from "@/components/UrlInput";
import { MockupPreview, type MockupPreviewHandle } from "@/components/MockupPreview";
import { SnapshotControls } from "@/components/SnapshotControls";
import { ProgressBar } from "@/components/ProgressBar";
import { PaywallDialog } from "@/components/PaywallDialog";
import { VideoMaker } from "@/components/VideoMaker";
import { BriefCard } from "@/components/BriefCard";
import type { Brief } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { accountChanged, useAccount } from "@/hooks/use-account";
import { useToast } from "@/hooks/use-toast";

type Screenshots = { mobile?: string; tablet?: string; laptop?: string; desktop?: string };
type NavigationPage = { url: string; screenshot: string; title?: string };

type CaptureResponse = {
  success: boolean;
  error?: string;
  code?: string;
  url?: string;
  watermark?: boolean;
  screenshots?: Screenshots;
  metadata?: { title?: string; description?: string } | null;
};

type AnalyzeResponse = { success: boolean; error?: string; url?: string; brief?: Brief; pagesRead?: number };
type Analysis = { url: string; brief: Brief; pagesRead: number };
type Output = "screenshots" | "video";

const ANALYZE_STAGES = ["Opening your website...", "Reading your key pages...", "Working out what your business is about..."];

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

/** The main tool: study a website first, then make device screenshots or a promo video from it. */
export function MockupTool() {
  const { toast } = useToast();
  const router = useRouter();
  const { account } = useAccount();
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
  const [watermark, setWatermark] = useState(false);
  const [navigationPages, setNavigationPages] = useState<NavigationPage[]>([]);
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [output, setOutput] = useState<Output | null>(null);

  const signIn = useCallback((url: string) => router.push(`/login?next=${encodeURIComponent(`/?url=${encodeURIComponent(url)}`)}`), [router]);

  const analyze = useCallback(
    async (submittedUrl: string) => {
      setAnalysis(null);
      setOutput(null);
      setHasSubmitted(false);
      setIsLoading(true);
      setProgress(8);
      setStatus(ANALYZE_STAGES[0]);
      let tick = 0;
      const timer = setInterval(() => {
        tick += 1;
        setProgress((p) => p + (92 - p) * 0.06);
        setStatus(ANALYZE_STAGES[tick < 6 ? 0 : tick < 14 ? 1 : 2]);
      }, 1000);
      try {
        const { status: code, data } = await postJson<AnalyzeResponse>("/api/analyze", { url: submittedUrl });
        if (code === 401) return signIn(submittedUrl);
        if (code === 402) return setPaywallReason(data.error ?? "You've reached this month's limit.");
        if (code === 429) return void toast({ title: "Daily limit reached", description: data.error, variant: "destructive" });
        if (!data.success || !data.brief || !data.url) throw new Error(data.error || "We couldn't read that website.");
        setAnalysis({ url: data.url, brief: data.brief, pagesRead: data.pagesRead ?? 1 });
      } catch (error) {
        toast({ title: "Website not analyzed", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
      } finally {
        clearInterval(timer);
        setIsLoading(false);
      }
    },
    [signIn, toast],
  );

  const captureScreenshots = useCallback(
    async (submittedUrl: string) => {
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
          signIn(submittedUrl);
          return;
        }
        if (capture.status === 429) {
          setHasSubmitted(false);
          toast({ title: "Daily limit reached", description: capture.data.error, variant: "destructive" });
          return;
        }
        if (capture.status === 402) {
          setHasSubmitted(false);
          setPaywallReason(capture.data.error ?? "You've reached this month's limit.");
          return;
        }
        if (!capture.data.success || !capture.data.screenshots) {
          throw new Error(capture.data.error || "Capture failed");
        }

        setScreenshots(capture.data.screenshots);
        setWatermark(!!capture.data.watermark);
        accountChanged();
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
                ? "Home page captured. The Launch pack and paid plans capture up to 5 pages."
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
    [signIn, toast],
  );

  // After signing in from a capture attempt, pick up where the user left off.
  useEffect(() => {
    if (initialUrl && !autoStarted.current) {
      autoStarted.current = true;
      void analyze(initialUrl);
    }
  }, [initialUrl, analyze]);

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
        <UrlInput onSubmit={analyze} isLoading={isLoading} initialUrl={initialUrl} />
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

      {analysis && (
        <>
          <BriefCard brief={analysis.brief} pagesRead={analysis.pagesRead} onChange={(brief) => setAnalysis({ ...analysis, brief })} />
          <section className="max-w-4xl mx-auto mb-12" aria-labelledby="choose">
            <h2 id="choose" className="text-xl font-semibold mb-3">What would you like to make?</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {(
                [
                  ["video", Clapperboard, "Promo video", "A 15, 30 or 60 second video that explains your business, with a voice-over and music."],
                  ["screenshots", Camera, "Screenshots", "Your website on a phone, tablet, laptop and desktop, as PNG images."],
                ] as const
              ).map(([id, Icon, title, text]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={output === id}
                  disabled={isLoading}
                  onClick={() => {
                    setOutput(id);
                    if (id === "screenshots" && !hasSubmitted) void captureScreenshots(analysis.url);
                  }}
                  className={cn(
                    "glass rounded-2xl p-5 text-left flex gap-4 transition-colors disabled:opacity-60",
                    output === id ? "border-primary bg-primary/10" : "hover:border-primary/50",
                  )}
                >
                  <Icon className="w-6 h-6 text-primary shrink-0 mt-0.5" aria-hidden />
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="block text-sm text-muted-foreground mt-1">{text}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
          {/* Kept mounted, so switching to screenshots and back keeps the video in progress. */}
          <div hidden={output !== "video"}>
            <VideoMaker
              key={analysis.url}
              url={analysis.url}
              brief={analysis.brief}
              account={account}
              onAuthRequired={() => signIn(analysis.url)}
              onLimit={(msg) => setPaywallReason(msg)}
            />
          </div>
        </>
      )}

      {hasSubmitted && output === "screenshots" && (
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
              siteUrl={analysis?.url ?? undefined}
              isCapturing={isCapturing}
              isLoading={isLoading}
              watermark={watermark}
            />
          </section>
        </div>
      )}
    </>
  );
}
