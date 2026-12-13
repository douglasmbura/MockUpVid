import { chromium, type Browser, type Page } from "playwright-core";
import { isBlockedDomain, isPublicHost } from "./safety.js";

export type DeviceKind = "desktop" | "mobile";

export type ClickTarget = { x: number; y: number; width: number; height: number; label: string };

export type CapturedPage = {
  url: string;
  title: string;
  /** Path of the full-page PNG on disk. */
  file: string;
  /** CSS pixel size of the viewport and the captured (possibly capped) page. */
  viewportWidth: number;
  viewportHeight: number;
  pageHeight: number;
  /** Where the tour clicks on this page to reach the next one (page coordinates, CSS px). */
  next?: ClickTarget;
  /** What the page says, for writing the voice-over script. */
  content?: PageContent;
};

export type PageContent = {
  description: string;
  headings: string[];
  /** Visible text from the top of the page down, trimmed. */
  text: string;
  /** Button and call-to-action labels. */
  actions: string[];
};

export type CaptureOptions = {
  url: string;
  outDir: string;
  device: DeviceKind;
  maxPages?: number;
  onProgress?: (fraction: number, stage: string) => void;
};

const DEVICES: Record<DeviceKind, { width: number; height: number; scale: number; mobile: boolean; ua?: string }> = {
  // 1440x900 at 2x gives crisp 1080p frames with room to zoom.
  desktop: { width: 1440, height: 900, scale: 2, mobile: false },
  mobile: {
    width: 390,
    height: 844,
    scale: 3,
    mobile: true,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
};

const MAX_PAGE_HEIGHT = { desktop: 5400, mobile: 6000 };

const CONSENT_SELECTORS = [
  "#onetrust-accept-btn-handler",
  "button#accept-cookies",
  "[data-testid='cookie-accept']",
  "button[aria-label*='accept' i]",
  "button:has-text('Accept all')",
  "button:has-text('Accept All')",
  "button:has-text('Accept')",
  "button:has-text('I agree')",
  "button:has-text('Got it')",
  "button:has-text('Allow all')",
];

export function chromiumPath(): string | undefined {
  return process.env.CHROMIUM_PATH || undefined;
}

async function dismissOverlays(page: Page) {
  for (const sel of CONSENT_SELECTORS) {
    const el = page.locator(sel).first();
    if (await el.isVisible({ timeout: 200 }).catch(() => false)) {
      await el.click({ timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(300);
      break;
    }
  }
}

/** Scrolls through the page so lazy-loaded images and animations fire, then returns to the top. */
async function warmUp(page: Page, maxHeight: number) {
  await page.evaluate(async (limit) => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const step = Math.max(300, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < Math.min(document.documentElement.scrollHeight, limit); y += step) {
      window.scrollTo(0, y);
      await sleep(120);
    }
    window.scrollTo(0, 0);
    await sleep(300);
  }, maxHeight);
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => undefined);
}

/** Picks up to `count` same-site links from the header/nav to tour, with their positions. */
async function pickNavTargets(page: Page, count: number): Promise<Array<ClickTarget & { href: string }>> {
  const candidates = await page.evaluate(() => {
    const origin = location.origin;
    const here = location.pathname.replace(/\/$/, "");
    const skip = /(login|log-in|signin|sign-in|signup|sign-up|register|account|cart|checkout|logout|privacy|terms|cookie|legal|mailto:|tel:|\.pdf$)/i;
    const scope = document.querySelectorAll("header a[href], nav a[href], [role='navigation'] a[href]");
    const links = (scope.length ? Array.from(scope) : Array.from(document.querySelectorAll("a[href]"))) as HTMLAnchorElement[];
    const seen = new Set<string>();
    const out: Array<{ href: string; x: number; y: number; width: number; height: number; label: string }> = [];
    for (const a of links) {
      let url: URL;
      try {
        url = new URL(a.href, location.href);
      } catch {
        continue;
      }
      const path = url.pathname.replace(/\/$/, "");
      if (url.origin !== origin || path === here || seen.has(path) || skip.test(url.href)) continue;
      const r = a.getBoundingClientRect();
      const style = getComputedStyle(a);
      const label = (a.innerText || a.getAttribute("aria-label") || "").trim();
      if (r.width < 8 || r.height < 8 || style.visibility === "hidden" || style.display === "none" || !label) continue;
      if (r.top + window.scrollY > 400) continue; // keep the tour to links visible near the top
      seen.add(path);
      out.push({ href: url.href, x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height, label: label.slice(0, 40) });
    }
    return out;
  });
  return candidates.slice(0, count);
}

/** Reads what the page says: meta description, headings, CTA labels and the main visible text. */
export async function readContent(page: Page, maxChars = 3500): Promise<PageContent> {
  const content = await page
    .evaluate((limit) => {
      const clean = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none";
      };
      const meta =
        document.querySelector<HTMLMetaElement>("meta[name='description']")?.content ||
        document.querySelector<HTMLMetaElement>("meta[property='og:description']")?.content ||
        "";
      const uniq = (xs: string[]) => Array.from(new Set(xs.filter(Boolean)));
      const headings = uniq(
        Array.from(document.querySelectorAll("h1, h2, h3"))
          .filter(visible)
          .map((h) => clean((h as HTMLElement).innerText).slice(0, 140)),
      ).slice(0, 24);
      const actions = uniq(
        Array.from(document.querySelectorAll("a[class*='btn' i], a[class*='button' i], button, [role='button']"))
          .filter(visible)
          .map((b) => clean((b as HTMLElement).innerText).slice(0, 40))
          .filter((t) => t.length > 1 && t.length <= 40),
      ).slice(0, 16);
      const main = document.querySelector("main") ?? document.body;
      const blocks = Array.from(main.querySelectorAll("h1, h2, h3, h4, p, li, blockquote, figcaption, td"))
        .filter((el) => visible(el) && !el.closest("nav, footer, [aria-hidden='true'], script, style, noscript"))
        .map((el) => clean((el as HTMLElement).innerText))
        .filter((t) => t.length > 2);
      let text = "";
      for (const b of uniq(blocks)) {
        if (text.length + b.length > limit) break;
        text += b + "\n";
      }
      return { description: clean(meta).slice(0, 300), headings, text: text.trim(), actions };
    }, maxChars)
    .catch(() => null);
  return content ?? { description: "", headings: [], text: "", actions: [] };
}

async function snapshot(page: Page, device: DeviceKind, file: string) {
  const cfg = DEVICES[device];
  const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const pageHeight = Math.max(cfg.height, Math.min(fullHeight, MAX_PAGE_HEIGHT[device]));
  // Make fixed/sticky headers render once at the top instead of repeating down the full-page image.
  await page.addStyleTag({ content: "*{scroll-behavior:auto!important}" }).catch(() => undefined);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: cfg.width, height: pageHeight }, fullPage: true, animations: "disabled" });
  return pageHeight;
}

/** Visits the site like a person would and saves full-page screenshots plus click targets. */
export async function captureTour(opts: CaptureOptions): Promise<CapturedPage[]> {
  const { url, outDir, device, maxPages = 3, onProgress } = opts;
  const start = new URL(url);
  if (isBlockedDomain(start.hostname) || !(await isPublicHost(start.hostname))) {
    throw new Error("This website can't be captured.");
  }

  const cfg = DEVICES[device];
  const browser: Browser = await chromium.launch({
    executablePath: chromiumPath(),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: cfg.width, height: cfg.height },
      deviceScaleFactor: cfg.scale,
      isMobile: cfg.mobile,
      hasTouch: cfg.mobile,
      userAgent: cfg.ua,
      locale: "en-US",
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    // tsx/esbuild adds __name() helpers to functions we pass to page.evaluate; define it in the page.
    await context.addInitScript("window.__name = window.__name || ((fn) => fn);");
    // Block requests to private networks (SSRF protection) and heavy media we never show.
    await context.route("**/*", async (route) => {
      const req = route.request();
      let host = "";
      try {
        host = new URL(req.url()).hostname;
      } catch {
        return route.abort();
      }
      if (!req.url().startsWith("http")) return route.continue();
      if (["media", "websocket", "eventsource"].includes(req.resourceType())) return route.abort();
      if (isBlockedDomain(host) || !(await isPublicHost(host))) return route.abort();
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const pages: CapturedPage[] = [];
    let targetUrl = start.href;
    const normalize = (u: string) => {
      const x = new URL(u);
      return `${x.origin}${x.pathname.replace(/\/$/, "")}`;
    };
    const visited = new Set([normalize(start.href)]);

    for (let i = 0; i < maxPages; i++) {
      onProgress?.(i / maxPages, i === 0 ? "Opening the website" : `Visiting page ${i + 1}`);
      const res = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25_000 }).catch(() => null);
      if (!res && i === 0) throw new Error("We couldn't open that website.");
      if (!res) break;
      await page.waitForLoadState("load", { timeout: 8000 }).catch(() => undefined);
      await dismissOverlays(page);
      await warmUp(page, MAX_PAGE_HEIGHT[device]);
      await dismissOverlays(page);

      const file = `${outDir}/${device}-${i}.png`;
      const title = (await page.title().catch(() => "")) || new URL(page.url()).hostname;
      const pageHeight = await snapshot(page, device, file);
      const content = await readContent(page);
      const captured: CapturedPage = {
        url: page.url(),
        title,
        file,
        viewportWidth: cfg.width,
        viewportHeight: cfg.height,
        pageHeight,
        content,
      };
      pages.push(captured);

      if (i === maxPages - 1) break;
      // Mobile nav is usually behind a menu button; mobile tours stay on one long page.
      if (device === "mobile") break;
      const next = (await pickNavTargets(page, 12)).find((t) => !visited.has(normalize(t.href)));
      if (!next) break;
      visited.add(normalize(next.href));
      captured.next = { x: next.x, y: next.y, width: next.width, height: next.height, label: next.label };
      targetUrl = next.href;
    }
    return pages;
  } finally {
    await browser.close();
  }
}
