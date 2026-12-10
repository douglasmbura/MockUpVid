import { describe, expect, it } from "vitest";
import { isBlockedDomain, isPrivateAddress } from "./safety";

describe("isPrivateAddress", () => {
  it("flags private, loopback, link-local and CGNAT ranges", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });
  it("allows public addresses", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
});

describe("isBlockedDomain", () => {
  it("blocks listed domains and their subdomains", () => {
    process.env.URL_BLOCKLIST = "bad.example, evil.test";
    expect(isBlockedDomain("bad.example")).toBe(true);
    expect(isBlockedDomain("www.bad.example")).toBe(true);
    expect(isBlockedDomain("notbad.example")).toBe(false);
    expect(isBlockedDomain("localhost")).toBe(true);
  });
});
