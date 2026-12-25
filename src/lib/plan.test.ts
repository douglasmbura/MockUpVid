import { describe, expect, it } from "vitest";
import { cleanBrief, cleanScenes, estimateSeconds, fitsLength, samePublicSite, tourPages, type Brief } from "./plan";
import { pickKeyPages, plainBrief, plainMarkdown } from "./analyze";
import { plainScript, trimToLength } from "./scriptwriter";

const SITE = "https://www.acme.com/";

describe("reading a site", () => {
  it("picks the pages that explain the business", () => {
    const links = ["/blog", "/login", "/careers", "/services/", "/about-us", "/pricing#faq", "/random", "/favicon.ico", "/fr/", "/site.webmanifest", "/privacy-policy"].map((p) => `https://acme.com${p}`);
    expect(pickKeyPages([...links, "https://other.com/about", "mailto:a@acme.com"], SITE)).toEqual([
      "https://acme.com/services/", "https://acme.com/about-us", "https://acme.com/pricing", "https://acme.com/random",
    ]);
  });

  it("writes a plain brief from titles, descriptions, headings and stated facts", () => {
    const markdown = plainMarkdown("# Books done for you\n![x](y.png)\n## [Invoices sent on time](https://acme.com/i)\nTrusted by 2,400 small businesses in Kenya\n## Any questions?");
    const b = plainBrief([{ url: SITE, title: "Home | Acme", description: "Acme does the books for small shops", markdown }], SITE);
    expect(b).toMatchObject({
      name: "Acme",
      offer: "Acme does the books for small shops.",
      benefits: ["Books done for you.", "Invoices sent on time."],
      proof: ["Trusted by 2,400 small businesses in Kenya."],
    });
  });
});

describe("cleaning input from the browser", () => {
  it("only keeps public pages on the same site", () => {
    expect(samePublicSite("https://acme.com/about", SITE)).toBe("https://acme.com/about");
    expect(samePublicSite("https://evil.com/", SITE)).toBeNull();
    expect(samePublicSite("http://127.0.0.1/", SITE)).toBeNull();
  });

  it("keeps known scenes in order and drops the rest", () => {
    const scenes = cleanScenes([{ kind: "cta", text: "Go.", page: "https://evil.com" }, { kind: "x", text: "no" }, { kind: "offer", text: " Hi  there. ", page: "https://acme.com/a" }, { kind: "proof", text: "" }], SITE);
    expect(scenes).toEqual([{ kind: "offer", text: "Hi there.", page: "https://acme.com/a" }, { kind: "cta", text: "Go." }]);
    expect(cleanScenes("nope", SITE)).toEqual([]);
  });
});

describe("scripts", () => {
  const brief: Brief = cleanBrief(
    {
      name: "Acme",
      offer: "Acme looks after bookkeeping for small shops. We send invoices, chase payments and file your tax returns.",
      problem: "Paperwork eats your evenings.",
      benefits: Array.from({ length: 6 }, (_, i) => `Benefit number ${i} saves you a good few hours of work every single week.`),
      proof: ["More than 2,400 shops use Acme."],
      cta: "Book a free call.",
    },
    SITE,
  );

  it.each([15, 30, 60] as const)("fits a %i-second video and ends with the web address", (sec) => {
    const s = plainScript(brief, SITE, sec);
    expect(fitsLength(s, sec)).toBe(true);
    expect(estimateSeconds(s)).toBeGreaterThan(sec * 0.45);
    expect(s[s.length - 1]).toEqual({ kind: "cta", text: "Book a free call. Visit acme.com today." });
  });

  it("trims whole sentences from an overlong script", () => {
    const long = [{ kind: "offer" as const, text: "One sentence that has quite a few words in it for sure. ".repeat(8).trim() }, { kind: "cta" as const, text: "Call us." }];
    const out = trimToLength(long, 15);
    expect(fitsLength(out, 15)).toBe(true);
    expect(out[1].text).toBe("Call us.");
  });

  it("tours the pages the script talks about first", () => {
    const scenes = [{ kind: "offer" as const, text: "a", page: "b" }];
    expect(tourPages(scenes, ["a", "b", "c", "d"], 30)).toEqual(["b", "a"]);
  });
});
