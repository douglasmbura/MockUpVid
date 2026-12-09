import "server-only";

const FIRECRAWL = "https://api.firecrawl.dev/v1";

export type DeviceType = "mobile" | "tablet" | "laptop" | "desktop";

export type CaptureResult = {
  screenshots: Partial<Record<DeviceType, string>>;
  metadata: { title?: string; description?: string; sourceURL?: string } | null;
  errors?: Partial<Record<DeviceType, string>>;
};

export type PageCapture = {
  url: string;
  screenshot: string | null;
  title?: string;
  description?: string;
};

function apiKey(): string {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) throw new Error("FIRECRAWL_API_KEY is not configured");
  return key;
}

async function firecrawl<T>(path: string, init: RequestInit = {}): Promise<{ ok: boolean; data: T }> {
  const res = await fetch(`${FIRECRAWL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, data };
}

type ScrapeResponse = {
  data?: { screenshot?: string; metadata?: { title?: string; description?: string; sourceURL?: string } };
  error?: string;
};

async function scrape(url: string, mobile: boolean) {
  return firecrawl<ScrapeResponse>("/scrape", {
    method: "POST",
    body: JSON.stringify({ url, formats: ["screenshot"], waitFor: 2500, mobile }),
  });
}

/**
 * Captures the site twice: once with a mobile viewport (used for phone and tablet frames)
 * and once with a desktop viewport (laptop and desktop frames). Previously the app made four
 * identical desktop captures, so phone frames showed a squeezed desktop layout.
 */
export async function captureDevices(url: string): Promise<CaptureResult> {
  const [mobile, desktop] = await Promise.all([scrape(url, true), scrape(url, false)]);

  const screenshots: CaptureResult["screenshots"] = {};
  const errors: CaptureResult["errors"] = {};

  const mobileShot = mobile.ok ? mobile.data.data?.screenshot : undefined;
  const desktopShot = desktop.ok ? desktop.data.data?.screenshot : undefined;

  if (mobileShot) {
    screenshots.mobile = mobileShot;
    screenshots.tablet = mobileShot;
  } else {
    errors.mobile = errors.tablet = mobile.data.error || "Failed to capture";
  }
  if (desktopShot) {
    screenshots.laptop = desktopShot;
    screenshots.desktop = desktopShot;
  } else {
    errors.laptop = errors.desktop = desktop.data.error || "Failed to capture";
  }

  const metadata = desktop.data.data?.metadata ?? mobile.data.data?.metadata ?? null;
  return { screenshots, metadata, errors: Object.keys(errors).length ? errors : undefined };
}

type CrawlStart = { id?: string; error?: string };
type CrawlStatus = {
  status?: "scraping" | "completed" | "failed" | "cancelled";
  data?: Array<{ screenshot?: string; metadata?: { title?: string; description?: string; sourceURL?: string } }>;
};

/** Crawls up to `maxPages` pages of the site and returns a screenshot of each. */
export async function crawlPages(url: string, maxPages = 5, timeoutMs = 75_000): Promise<PageCapture[]> {
  const start = await firecrawl<CrawlStart>("/crawl", {
    method: "POST",
    body: JSON.stringify({ url, limit: maxPages, scrapeOptions: { formats: ["screenshot"], waitFor: 2000 } }),
  });
  if (!start.ok || !start.data.id) {
    throw new Error(start.data.error || "Could not start navigation");
  }

  const deadline = Date.now() + timeoutMs;
  let last: CrawlStatus | null = null;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const status = await firecrawl<CrawlStatus>(`/crawl/${start.data.id}`);
    last = status.data;
    if (last.status === "completed" || last.status === "failed" || last.status === "cancelled") break;
  }

  const pages = (last?.data ?? []).map((page) => ({
    url: page.metadata?.sourceURL || url,
    screenshot: page.screenshot ?? null,
    title: page.metadata?.title,
    description: page.metadata?.description,
  }));
  if (!pages.length) throw new Error(last?.status === "failed" ? "Navigation failed" : "Navigation timed out");
  return pages;
}
