import "server-only";
import { captureViewport, type DeviceType } from "@/lib/devices";

// Firecrawl shut down its v1 API on December 10, 2026; v2 is the current API.
const FIRECRAWL = "https://api.firecrawl.dev/v2";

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

export async function firecrawl<T>(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(`${FIRECRAWL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

/** Firecrawl's title/description can be a string or a list of strings. */
function text(v: unknown): string | undefined {
  if (Array.isArray(v)) return typeof v[0] === "string" ? v[0] : undefined;
  return typeof v === "string" ? v : undefined;
}

type RawMetadata = { title?: unknown; description?: unknown; sourceURL?: string; url?: string };
function meta(m: RawMetadata | undefined) {
  if (!m) return undefined;
  return { title: text(m.title), description: text(m.description), sourceURL: m.sourceURL || m.url };
}

/** Explains a failed Firecrawl call in terms the site owner can act on. */
export function firecrawlProblem(status: number, error?: string): string {
  if (status === 401 || status === 403) return "The FIRECRAWL_API_KEY is invalid.";
  if (status === 402) return "The Firecrawl account is out of credits.";
  if (status === 429) return "Firecrawl rate limit reached. Try again in a minute.";
  return error || `Firecrawl returned HTTP ${status}.`;
}

/** Checks the key and remaining credits without spending any. */
export async function firecrawlStatus(): Promise<{ ok: boolean; problem?: string; remainingCredits?: number }> {
  try {
    const res = await firecrawl<{ data?: { remainingCredits?: number }; error?: string }>("/team/credit-usage");
    if (!res.ok) return { ok: false, problem: firecrawlProblem(res.status, res.data.error) };
    const remaining = res.data.data?.remainingCredits;
    return { ok: remaining === undefined || remaining > 0, remainingCredits: remaining, ...(remaining === 0 ? { problem: "Out of credits." } : {}) };
  } catch (err) {
    return { ok: false, problem: err instanceof Error ? err.message : "Unreachable" };
  }
}

type ScrapeResponse = {
  data?: { screenshot?: string; metadata?: RawMetadata };
  error?: string;
};

function screenshotFormat(device: DeviceType) {
  return { type: "screenshot", fullPage: false, viewport: captureViewport(device) };
}

async function scrape(url: string, device: DeviceType) {
  return firecrawl<ScrapeResponse>("/scrape", {
    method: "POST",
    body: JSON.stringify({ url, formats: [screenshotFormat(device)], waitFor: 2500, mobile: device === "mobile", maxAge: 0 }),
  });
}

/**
 * Captures the site once per layout: phone, tablet and desktop. Each capture uses a browser window with the
 * width of a real device and the shape of that frame's screen, so nothing has to be stretched or cropped.
 * Laptop and desktop frames share one capture because sites show the same layout on both.
 */
export async function captureDevices(url: string): Promise<CaptureResult> {
  const layouts: Array<{ capture: DeviceType; frames: DeviceType[] }> = [
    { capture: "mobile", frames: ["mobile"] },
    { capture: "tablet", frames: ["tablet"] },
    { capture: "laptop", frames: ["laptop", "desktop"] },
  ];
  const results = await Promise.all(layouts.map(({ capture }) => scrape(url, capture)));

  const screenshots: CaptureResult["screenshots"] = {};
  const errors: CaptureResult["errors"] = {};
  layouts.forEach(({ frames }, i) => {
    const res = results[i];
    const shot = res.ok ? res.data.data?.screenshot : undefined;
    for (const frame of frames) {
      if (shot) screenshots[frame] = shot;
      else errors[frame] = res.ok ? "No screenshot returned" : firecrawlProblem(res.status, res.data.error);
    }
  });

  const [mobile, tablet, desktop] = results.map((r) => meta(r.data.data?.metadata));
  const metadata = desktop ?? mobile ?? tablet ?? null;
  return { screenshots, metadata, errors: Object.keys(errors).length ? errors : undefined };
}

/** Captures specific pages as they look on one device. A page that fails has a null screenshot. */
export async function capturePages(urls: string[], device: DeviceType): Promise<PageCapture[]> {
  return Promise.all(
    urls.map(async (url) => {
      const res = await scrape(url, device).catch(() => null);
      if (!res?.ok) console.error("page capture failed", device, url, res ? firecrawlProblem(res.status, res.data.error) : "network error");
      const m = meta(res?.data.data?.metadata);
      return { url, screenshot: (res?.ok && res.data.data?.screenshot) || null, title: m?.title, description: m?.description };
    }),
  );
}

type CrawlStart = { id?: string; error?: string };
type CrawlStatus = {
  status?: "scraping" | "completed" | "failed" | "cancelled";
  data?: Array<{ screenshot?: string; metadata?: RawMetadata }>;
};

/** Crawls up to `maxPages` pages of the site and returns a desktop screenshot of each. */
export async function crawlPages(url: string, maxPages = 5, timeoutMs = 75_000): Promise<PageCapture[]> {
  const start = await firecrawl<CrawlStart>("/crawl", {
    method: "POST",
    body: JSON.stringify({ url, limit: maxPages, scrapeOptions: { formats: [screenshotFormat("laptop")], waitFor: 2000, maxAge: 0 } }),
  });
  if (!start.ok || !start.data.id) {
    throw new Error(firecrawlProblem(start.status, start.data.error || "Could not start navigation"));
  }

  const deadline = Date.now() + timeoutMs;
  let last: CrawlStatus | null = null;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const status = await firecrawl<CrawlStatus>(`/crawl/${start.data.id}`);
    last = status.data;
    if (last.status === "completed" || last.status === "failed" || last.status === "cancelled") break;
  }

  const pages = (last?.data ?? []).map((page) => {
    const m = meta(page.metadata);
    return { url: m?.sourceURL || url, screenshot: page.screenshot ?? null, title: m?.title, description: m?.description };
  });
  if (!pages.length) throw new Error(last?.status === "failed" ? "Navigation failed" : "Navigation timed out");
  return pages;
}
