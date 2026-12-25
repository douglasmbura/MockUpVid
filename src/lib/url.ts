/**
 * Normalises a user-supplied URL and rejects anything that isn't a public http(s) site.
 * Returns null when the URL is not acceptable.
 */
export function normalizePublicUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let value = input.trim();
  if (!value || value.length > 2048) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") return null;
  // Block literal private, loopback and link-local IPv4/IPv6 addresses.
  if (/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return null;
  if (host.startsWith("[")) return null;

  return url.toString();
}

/** Whether two URLs are on the same website, ignoring a leading "www.". */
export function isSameSite(a: string, b: string): boolean {
  const host = (u: string) => new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  return host(a) === host(b);
}

/** Domains that may not be captured: URL_BLOCKLIST env (comma-separated), matching subdomains too. */
export function isBlockedUrl(url: string): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return (process.env.URL_BLOCKLIST ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean)
    .some((d) => host === d || host.endsWith(`.${d}`));
}
