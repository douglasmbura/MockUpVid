import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True for loopback, private, link-local, CGNAT and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

const resolved = new Map<string, boolean>();

/** Resolves a hostname and reports whether every address is public. Cached per process. */
export async function isPublicHost(hostname: string): Promise<boolean> {
  // Local development and tests only; never set this in production.
  if (process.env.ALLOW_PRIVATE_HOSTS === "1") return true;
  const host = hostname.replace(/^\[|\]$/g, "");
  if (resolved.has(host)) return resolved.get(host)!;
  let ok = false;
  try {
    if (isIP(host)) ok = !isPrivateAddress(host);
    else {
      const addrs = await lookup(host, { all: true });
      ok = addrs.length > 0 && addrs.every((a) => !isPrivateAddress(a.address));
    }
  } catch {
    ok = false;
  }
  resolved.set(host, ok);
  return ok;
}

const DEFAULT_BLOCKLIST = ["localhost", "metadata.google.internal"];

/** Domains that may not be captured (env URL_BLOCKLIST, comma-separated, matches subdomains too). */
export function isBlockedDomain(hostname: string): boolean {
  if (process.env.ALLOW_PRIVATE_HOSTS === "1") return false;
  const list = [...DEFAULT_BLOCKLIST, ...(process.env.URL_BLOCKLIST ?? "").split(",")]
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  const host = hostname.toLowerCase();
  return list.some((d) => host === d || host.endsWith(`.${d}`));
}
