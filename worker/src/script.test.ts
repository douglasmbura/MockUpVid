import { describe, expect, it } from "vitest";
import { fallbackScenes, readPlan, splitSentences } from "./script";
import { speakable } from "./tts";

describe("readPlan", () => {
  it("keeps an approved plan and drops empty scenes", () => {
    const plan = readPlan({ name: " Acme ", lengthSec: 15, scenes: [{ kind: "offer", text: " Meet Acme. " }, { kind: "proof", text: " " }], pages: ["https://acme.com/pricing", 4] });
    expect(plan).toEqual({ name: "Acme", lengthSec: 15, scenes: [{ kind: "offer", text: "Meet Acme." }], pages: ["https://acme.com/pricing"] });
  });

  it("falls back to 30 seconds for old jobs and unknown lengths", () => {
    for (const v of [null, "x", { hook: "Hi", pages: [["a"]], cta: "b" }, { lengthSec: 900 }]) {
      expect(readPlan(v)).toEqual({ lengthSec: 30, scenes: [], pages: [] });
    }
  });
});

describe("fallbackScenes", () => {
  it("uses the site's own words", () => {
    const s = fallbackScenes("Acme", "https://www.acme.com/", {
      description: "The fastest way to ship web apps. Trusted by teams.",
      headings: ["Ship faster with Acme", "Deploy in one click from GitHub"],
      text: "",
      actions: [],
    });
    expect(s.map((x) => x.text)).toEqual(["Meet Acme. The fastest way to ship web apps.", "Deploy in one click from GitHub.", "Visit acme.com to get started today."]);
  });
});

describe("speech text", () => {
  it("splits sentences without breaking web addresses", () => {
    expect(splitSentences("Try acme.com today. It's free! 20 tools.")).toEqual(["Try acme.com today.", "It's free!", "20 tools."]);
  });

  it("reads web addresses and symbols aloud", () => {
    expect(speakable("Visit www.acme.co.uk & start today.")).toBe("Visit acme dot co dot uk and start today.");
    expect(speakable("Node.js® runs anywhere.")).toBe("Node.js runs anywhere.");
  });
});
