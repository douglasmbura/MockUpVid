import { describe, expect, it } from "vitest";
import { isSameSite, normalizePublicUrl } from "./url";

describe("normalizePublicUrl", () => {
  it("adds https and keeps public URLs", () => {
    expect(normalizePublicUrl("example.com")).toBe("https://example.com/");
    expect(normalizePublicUrl(" http://example.com/a?b=1 ")).toBe("http://example.com/a?b=1");
  });
  it("rejects private, local and non-http targets", () => {
    for (const bad of ["localhost:3000", "http://127.0.0.1", "10.0.0.5", "http://192.168.1.1", "http://169.254.169.254/latest", "ftp://example.com", "javascript:alert(1)", "http://[::1]/", "intranet", "", 42]) {
      expect(normalizePublicUrl(bad), String(bad)).toBeNull();
    }
  });
});

describe("isSameSite", () => {
  it("ignores www but not other hosts", () => {
    expect(isSameSite("https://www.a.com/x", "https://a.com/")).toBe(true);
    expect(isSameSite("https://a.com.evil.com/", "https://a.com/")).toBe(false);
  });
});
