import { describe, expect, it } from "vitest";
import { fallbackScript } from "./script";
import { speakable } from "./tts";

const content = (headings: string[], description = "") => ({ description, headings, text: "", actions: [] });

describe("fallbackScript", () => {
  it("writes one entry per page from the site's own words", () => {
    const s = fallbackScript("Acme", "https://www.acme.com/", [
      { url: "https://acme.com", title: "Acme", content: content(["Ship faster with Acme", "Deploy in one click from GitHub", "Preview every pull request automatically"], "The fastest way to ship web apps. Trusted by teams.") },
      { url: "https://acme.com/pricing", title: "Pricing", content: content(["Simple pricing for every team size"]) },
    ]);
    expect(s.hook).toBe("Meet Acme. The fastest way to ship web apps.");
    expect(s.pages).toHaveLength(2);
    expect(s.pages[0]).toContain("Deploy in one click from GitHub.");
    expect(s.pages[1]).toEqual(["Simple pricing for every team size."]);
    expect(s.cta).toBe("Visit acme.com to get started today.");
  });

  it("skips a long meta description in the hook", () => {
    const long = "Node is a free, open-source, cross-platform JavaScript runtime environment that lets developers create servers, web apps, command line tools and scripts.";
    const s = fallbackScript("Node", "https://nodejs.org", [{ url: "https://nodejs.org", title: "Node", content: content(["Run JavaScript Everywhere"], long) }]);
    expect(s.hook).toBe("Meet Node. Run JavaScript Everywhere.");
  });
});

describe("speakable", () => {
  it("reads web addresses and symbols aloud", () => {
    expect(speakable("Visit www.acme.co.uk & start today.")).toBe("Visit acme dot co dot uk and start today.");
    expect(speakable("Node.js® runs anywhere.")).toBe("Node.js runs anywhere.");
  });
});
