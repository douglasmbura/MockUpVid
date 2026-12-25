import { afterEach, describe, expect, it, vi } from "vitest";
import { captureViewport } from "./devices";
import { captureDevices, capturePages, firecrawlProblem } from "./firecrawl";

afterEach(() => vi.unstubAllGlobals());

describe("firecrawl", () => {
  it("calls the v2 scrape API with a screenshot format object", async () => {
    process.env.FIRECRAWL_API_KEY = "fc-test";
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, data: { screenshot: "https://x/s.png", metadata: { title: ["Hi"], url: "https://a.b/" } } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await captureDevices("https://a.b/");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.firecrawl.dev/v2/scrape");
    expect(JSON.parse(String(init.body)).formats).toEqual([
      { type: "screenshot", fullPage: false, viewport: captureViewport("mobile") },
    ]);
    expect(result.screenshots.desktop).toBe("https://x/s.png");
    expect(result.metadata).toEqual({ title: "Hi", description: undefined, sourceURL: "https://a.b/" });
  });

  it("captures phone, tablet and desktop layouts separately", async () => {
    process.env.FIRECRAWL_API_KEY = "fc-test";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const { mobile, formats } = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ data: { screenshot: `${formats[0].viewport.width}-${mobile}` } }));
      }),
    );
    const { screenshots } = await captureDevices("https://a.b/");
    expect(screenshots).toEqual({ mobile: "390-true", tablet: "820-false", laptop: "1440-false", desktop: "1440-false" });
  });

  it("keeps the other pages when one page fails", async () => {
    process.env.FIRECRAWL_API_KEY = "fc-test";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) =>
        JSON.parse(String(init.body)).url.endsWith("/bad")
          ? new Response("{}", { status: 500 })
          : new Response(JSON.stringify({ data: { screenshot: "ok" } })),
      ),
    );
    const pages = await capturePages(["https://a.b/", "https://a.b/bad"], "mobile");
    expect(pages.map((p) => p.screenshot)).toEqual(["ok", null]);
  });

  it("explains account problems", async () => {
    process.env.FIRECRAWL_API_KEY = "fc-test";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false, error: "Payment required" }), { status: 402 })));
    const result = await captureDevices("https://a.b/");
    expect(result.screenshots).toEqual({});
    expect(result.errors?.desktop).toBe("The Firecrawl account is out of credits.");
    expect(firecrawlProblem(401)).toMatch(/invalid/);
  });
});
