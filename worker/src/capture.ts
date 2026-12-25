import { chromium, errors, type Browser, type Page } from "playwright-core";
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
  /** Pages to tour after the first, in order. Without them the tour follows the site's own menu. */
  tourUrls?: string[];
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

/**
 * Lets us slow down and stop a page's requestAnimationFrame loops. The worker has no GPU, so a WebGL or
 * canvas animation keeps the renderer so busy that a screenshot can wait forever for its turn.
 * - Once frames take longer than 100 ms, the page only gets one now and then, leaving time for everything else.
 * - While frozen it gets none. Resize events are hidden too: a full-page shot fires one, and canvases
 *   clear themselves on it.
 */
const FREEZE_SCRIPT = `(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window);
  const later = window.setTimeout.bind(window);
  const pending = new Map();
  let frozen = false, nextId = 1, resumeAt = 0;
  window.requestAnimationFrame = (cb) => {
    const id = nextId++;
    if (frozen) return id;
    const ask = () => {
      if (frozen || !pending.has(id)) return;
      const from = performance.now();
      pending.set(id, raf((t) => {
        pending.delete(id);
        if (frozen) return;
        const took = performance.now() - from;
        if (took > 100) resumeAt = performance.now() + Math.min(1000, took * 3);
        cb(t);
      }));
    };
    pending.set(id, 0);
    const wait = resumeAt - performance.now();
    if (wait > 0) later(ask, wait); else ask();
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const real = pending.get(id);
    pending.delete(id);
    if (real) caf(real);
  };
  window.addEventListener("resize", (e) => { if (frozen) e.stopImmediatePropagation(); }, true);
  Object.defineProperty(window, "__mockupvidFreeze", { value: () => { frozen = true; } });
})();`;

async function freezeAnimations(page: Page) {
  const all = Promise.all(page.frames().map((f) => f.evaluate("window.__mockupvidFreeze?.()").catch(() => undefined)));
  // A stuck third-party frame must not hold up the capture.
  await Promise.race([all, page.waitForTimeout(10_000)]).catch(() => undefined);
}

// Effects that are very slow to draw without a GPU. Only removed when the faithful shot timed out.
const LIGHT_CSS = "*,*::before,*::after{filter:none!important;backdrop-filter:none!important;mix-blend-mode:normal!important}";

class ScreenshotStalledError extends Error {
  constructor() {
    super("Taking a picture of this website took too long.");
  }
}

async function snapshot(page: Page, device: DeviceKind, file: string) {
  const cfg = DEVICES[device];
  const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const pageHeight = Math.max(cfg.height, Math.min(fullHeight, MAX_PAGE_HEIGHT[device]));
  // Make fixed/sticky headers render once at the top instead of repeating down the full-page image.
  await page.addStyleTag({ content: "*{scroll-behavior:auto!important}" }).catch(() => undefined);
  await freezeAnimations(page);
  const shot = { path: file, clip: { x: 0, y: 0, width: cfg.width, height: pageHeight }, fullPage: true, animations: "disabled" } as const;
  try {
    await page.screenshot({ ...shot, timeout: 20_000 });
  } catch (e) {
    if (!(e instanceof errors.TimeoutError)) throw e;
    console.warn(`screenshot of ${page.url()} timed out, retrying without heavy effects`);
    await page.addStyleTag({ content: LIGHT_CSS }).catch(() => undefined);
    try {
      await page.screenshot({ ...shot, scale: "css", timeout: 20_000 });
    } catch (again) {
      if (!(again instanceof errors.TimeoutError)) throw again;
      console.error(`screenshot of ${page.url()} timed out twice`);
      throw new ScreenshotStalledError();
    }
  }
  return pageHeight;
}

/** Visits the site like a person would and saves full-page screenshots plus click targets. */
export async function captureTour(opts: CaptureOptions): Promise<CapturedPage[]> {
  try {
    return await captureOnce(opts);
  } catch (e) {
    if (!(e instanceof ScreenshotStalledError)) throw e;
    // Chromium itself can get stuck on a busy server, even on a light page; a new one usually works.
    console.warn(`capture of ${opts.url} (${opts.device}) stalled, starting over in a new browser`);
    return captureOnce(opts);
  }
}

async function captureOnce(opts: CaptureOptions): Promise<CapturedPage[]> {
  const { url, outDir, device, maxPages = 3, tourUrls = [], onProgress } = opts;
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
    await context.addInitScript(FREEZE_SCRIPT);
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
    const planned = tourUrls.filter((u) => {
      const host = (h: string) => h.replace(/^www\./, "");
      return URL.canParse(u) && /^https?:$/.test(new URL(u).protocol) && host(new URL(u).hostname) === host(start.hostname);
    });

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
      let pageHeight: number;
      try {
        pageHeight = await snapshot(page, device, file);
      } catch (e) {
        if (i === 0) throw e;
        // A later page failing shouldn't lose the video: end the tour on the page before it.
        console.warn(`skipping ${page.url()}:`, e instanceof Error ? e.message : e);
        delete pages[i - 1].next;
        break;
      }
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
      visited.add(normalize(page.url()));
      const wanted = planned.find((u) => !visited.has(normalize(u)));
      // Mobile menus are usually behind a button, so phone tours only visit the planned pages.
      if (device === "mobile" && !wanted) break;
      const links = device === "mobile" ? [] : await pickNavTargets(page, 40);
      const next = links.find((t) => (wanted ? normalize(t.href) === normalize(wanted) : !visited.has(normalize(t.href))));
      if (!next && !wanted) break;
      targetUrl = next?.href ?? wanted!;
      visited.add(normalize(targetUrl));
      // A planned page that isn't in the menu simply slides in, without a click.
      if (next) captured.next = { x: next.x, y: next.y, width: next.width, height: next.height, label: next.label };
    }
    return pages;
  } finally {
    await browser.close();
  }
}
