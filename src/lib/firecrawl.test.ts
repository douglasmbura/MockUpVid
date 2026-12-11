import { afterEach, describe, expect, it, vi } from "vitest";
import { captureDevices, firecrawlProblem } from "./firecrawl";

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
    expect(JSON.parse(String(init.body)).formats).toEqual([{ type: "screenshot", fullPage: false }]);
    expect(result.screenshots.desktop).toBe("https://x/s.png");
    expect(result.metadata).toEqual({ title: "Hi", description: undefined, sourceURL: "https://a.b/" });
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
