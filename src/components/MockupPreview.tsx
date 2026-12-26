"use client";

import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from "react";
import { motion } from "framer-motion";
import { DeviceFrame } from "./DeviceFrame";
import { DeviceColorPicker, DeviceColorTheme } from "./DeviceColorPicker";
import { ImagePreviewModal } from "./ImagePreviewModal";
import { NavigationCarousel } from "./NavigationCarousel";
import { Download, Layers, Loader2, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { DeviceAnglePicker } from "./DeviceAnglePicker";
import { deviceToPng, type DeviceAngle } from "@/lib/device-image";
import { useDevicePages } from "@/hooks/use-device-pages";
import type { DeviceType } from "@/lib/devices";

interface NavigationPage {
  url: string;
  screenshot: string;
  title?: string;
}

interface MockupPreviewProps {
  screenshots: {
    mobile?: string;
    tablet?: string;
    laptop?: string;
    desktop?: string;
  };
  navigationFrames?: string[];
  navigationPages?: NavigationPage[];
  /** The captured website, needed to capture its pages in phone and tablet layouts. */
  siteUrl?: string;
  isCapturing?: boolean;
  isLoading?: boolean;
  /** Put the MockupVid mark on exported images (Free plan). */
  watermark?: boolean;
  onCaptureComplete?: (snapshots: Record<string, string>) => void;
}

export interface MockupPreviewHandle {
  captureSnapshots: () => Promise<Record<string, string>>;
}

export const MockupPreview = forwardRef<MockupPreviewHandle, MockupPreviewProps>(
  ({ screenshots, navigationFrames = [], navigationPages = [], siteUrl, isCapturing, isLoading, watermark, onCaptureComplete }, ref) => {
    const { toast } = useToast();
    const [colorTheme, setColorTheme] = useState<DeviceColorTheme>("space-gray");
    const [angle, setAngle] = useState<DeviceAngle>("right");
    const [viewMode, setViewMode] = useState<"devices" | "walkthrough">("devices");
    const [capturedSnapshots, setCapturedSnapshots] = useState<Record<string, string>>({});
    const [isDownloadingAll, setIsDownloadingAll] = useState(false);
    const [downloadProgress, setDownloadProgress] = useState(0);

    // Image preview modal state
    const [previewDevice, setPreviewDevice] = useState<"mobile" | "tablet" | "laptop" | "desktop" | null>(null);

    const deviceRefs = useRef<Record<string, HTMLDivElement | null>>({});

    const captureSnapshots = async (): Promise<Record<string, string>> => {
      const deviceTypes = ["mobile", "tablet", "laptop", "desktop"] as const;
      const snapshots: Record<string, string> = {};

      for (const type of deviceTypes) {
        const element = deviceRefs.current[type];
        if (!element) continue;

        try {
          snapshots[type] = await deviceToPng(element, type, screenshots[type], colorTheme, angle, watermark);
        } catch (error) {
          console.error(`Snapshot capture error for ${type}:`, error);
        }
      }

      setCapturedSnapshots(snapshots);
      onCaptureComplete?.(snapshots);
      return snapshots;
    };

    useImperativeHandle(ref, () => ({
      captureSnapshots,
    }));

    // Download single snapshot
    const downloadSnapshot = (type: string, dataUrl: string) => {
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `mockup-${type}-${colorTheme}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      toast({
        title: "Download started",
        description: `${type.charAt(0).toUpperCase() + type.slice(1)} snapshot downloading...`,
      });
    };

    // Open image preview modal
    const openImagePreview = (type: "mobile" | "tablet" | "laptop" | "desktop") => {
      if (capturedSnapshots[type]) {
        setPreviewDevice(type);
      }
    };

    const downloadAllSnapshots = async () => {
      const snapshots = Object.entries(capturedSnapshots);
      if (snapshots.length === 0) {
        toast({
          title: "No snapshots available",
          description: "Capture snapshots first before downloading.",
          variant: "destructive",
        });
        return;
      }

      setIsDownloadingAll(true);
      setDownloadProgress(0);

      try {
        const zip = new (await import("jszip")).default();

        for (let i = 0; i < snapshots.length; i++) {
          const [type, dataUrl] = snapshots[i];
          setDownloadProgress(Math.round(((i + 1) / snapshots.length) * 80));

          // Convert data URL to blob
          const response = await fetch(dataUrl);
          const blob = await response.blob();
          zip.file(`mockup-${type}-${colorTheme}.png`, blob);
        }

        setDownloadProgress(90);
        const zipBlob = await zip.generateAsync({ type: "blob" });
        setDownloadProgress(100);

        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `mockups-${colorTheme}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        toast({
          title: "Download complete",
          description: `Downloaded ${snapshots.length} snapshots as ZIP.`,
        });
      } catch (error) {
        console.error("Download error:", error);
        toast({
          title: "Download failed",
          description: "Some snapshots could not be downloaded.",
          variant: "destructive",
        });
      } finally {
        setIsDownloadingAll(false);
        setDownloadProgress(0);
      }
    };

    const hasCapturedSnapshots = Object.keys(capturedSnapshots).length > 0;
    const hasNavigationPages = navigationPages.length > 1 || navigationFrames.length > 1;
    
    // Build navigation pages from frames if not provided directly
    const effectiveNavigationPages: NavigationPage[] = navigationPages.length > 0
      ? navigationPages
      : navigationFrames.map((screenshot, idx) => ({
          url: `page-${idx + 1}`,
          screenshot,
          title: `Page ${idx + 1}`,
        }));

    // The crawl captures desktop layouts, so phones and tablets get their own captures of the same pages.
    const { get: getDevicePages, load: loadDevicePages } = useDevicePages(siteUrl, navigationPages, screenshots);
    useEffect(() => {
      if (viewMode !== "walkthrough") return;
      void loadDevicePages("mobile");
      void loadDevicePages("tablet");
    }, [viewMode, loadDevicePages]);

    const renderCarousel = (type: DeviceType) => {
      if (type === "laptop" || type === "desktop") {
        return <NavigationCarousel pages={effectiveNavigationPages} colorTheme={colorTheme} angle={angle} deviceType={type} watermark={watermark} />;
      }
      const entry = getDevicePages(type);
      if (entry?.status === "ready") {
        return <NavigationCarousel pages={entry.pages} colorTheme={colorTheme} angle={angle} deviceType={type} watermark={watermark} />;
      }
      if (entry?.status === "failed") {
        return (
          <div className="flex max-w-[280px] flex-col items-center gap-4">
            <DeviceFrame type={type} colorTheme={colorTheme} />
            <p className="text-center text-xs text-muted-foreground">
              The {type} pages couldn&apos;t be captured. {entry.error}
            </p>
            <Button size="sm" variant="outline" className="text-xs" onClick={() => void loadDevicePages(type, true)}>
              Try again
            </Button>
          </div>
        );
      }
      return (
        <div className="flex flex-col items-center gap-4" aria-live="polite">
          <DeviceFrame type={type} isLoading colorTheme={colorTheme} />
          <p className="text-xs text-muted-foreground">Capturing the {type} layout...</p>
        </div>
      );
    };

    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.3 }}
        className="w-full"
      >
        {/* Section header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <Layers className="w-5 h-5 text-primary" />
            <h2 className="text-xl font-semibold">Device Mockups</h2>
            {isCapturing && (
              <span className="flex items-center gap-2 text-sm text-primary">
                <Loader2 className="w-4 h-4 animate-spin" />
                Capturing...
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <DeviceAnglePicker value={angle} onChange={setAngle} />
            <DeviceColorPicker selectedTheme={colorTheme} onThemeChange={setColorTheme} />

            {isDownloadingAll ? (
              <div className="flex items-center gap-3 glass px-4 py-2 rounded-xl">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <div className="flex flex-col gap-1 min-w-[100px]">
                  <span className="text-xs text-muted-foreground">Creating ZIP...</span>
                  <Progress value={downloadProgress} className="h-1.5" />
                </div>
              </div>
            ) : (
              hasCapturedSnapshots && viewMode === "devices" && (
                <Button
                  variant="outline"
                  className="rounded-xl border-primary/30 hover:border-primary hover:bg-primary/10"
                  onClick={downloadAllSnapshots}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download All (ZIP)
                </Button>
              )
            )}
          </div>
        </div>

        {/* View mode tabs */}
        {hasNavigationPages && (
          <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as "devices" | "walkthrough")} className="mb-8">
            <TabsList className="grid w-full max-w-md mx-auto grid-cols-2">
              <TabsTrigger value="devices" className="flex items-center gap-2">
                <Layers className="w-4 h-4" />
                Device Overview
              </TabsTrigger>
              <TabsTrigger value="walkthrough" className="flex items-center gap-2">
                <Images className="w-4 h-4" />
                Page Walkthrough
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        {/* Device grid view */}
        {viewMode === "devices" && (
          <div className="flex flex-wrap items-end justify-center gap-x-12 gap-y-10">
            {(["mobile", "tablet", "laptop", "desktop"] as const).map((type) => (
              <div
                key={type}
                ref={(el) => {
                  deviceRefs.current[type] = el;
                }}
              >
                <DeviceFrame
                  type={type}
                  screenshot={screenshots[type]}
                  isLoading={isLoading}
                  colorTheme={colorTheme}
                  angle={angle}
                  onDownload={
                    capturedSnapshots[type]
                      ? () => openImagePreview(type)
                      : undefined
                  }
                  hasSnapshot={!!capturedSnapshots[type]}
                />
              </div>
            ))}
          </div>
        )}

        {/* Walkthrough carousel view */}
        {viewMode === "walkthrough" && hasNavigationPages && (
          <div className="flex flex-wrap items-start justify-center gap-x-12 gap-y-10">
            {(["mobile", "tablet", "laptop", "desktop"] as const).map((type) => (
              <div key={type} className="flex flex-col items-center">
                <h3 className="text-sm font-medium text-muted-foreground mb-4 capitalize">
                  {type}
                </h3>
                {renderCarousel(type)}
              </div>
            ))}
          </div>
        )}

        {/* Navigation frame indicator (only show in devices mode) */}
        {viewMode === "devices" && navigationFrames.length > 1 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 flex justify-center"
          >
            <Button
              variant="ghost"
              className="glass px-4 py-2 rounded-full"
              onClick={() => setViewMode("walkthrough")}
            >
              <Images className="w-4 h-4 mr-2" />
              <span className="text-sm">
                View {navigationFrames.length} pages as slideshow →
              </span>
            </Button>
          </motion.div>
        )}

        {/* Image Preview Modal */}
        <ImagePreviewModal
          isOpen={previewDevice !== null}
          onClose={() => setPreviewDevice(null)}
          imageUrl={previewDevice ? capturedSnapshots[previewDevice] : null}
          deviceType={previewDevice || "mobile"}
          colorTheme={colorTheme}
        />
      </motion.div>
    );
  }
);

MockupPreview.displayName = "MockupPreview";
