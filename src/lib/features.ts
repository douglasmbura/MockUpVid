/**
 * Sign-in switch. When off (the default), everyone uses the app as a guest with per-visitor and
 * daily limits, and sign-in, accounts and checkout are hidden. Set NEXT_PUBLIC_AUTH_ENABLED=true in
 * Vercel and redeploy to require sign-in and turn plans and payments back on.
 */
export const AUTH_ENABLED = process.env.NEXT_PUBLIC_AUTH_ENABLED === "true";

function intEnv(name: string, fallback: number): number {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Guest limits (server-side only). Override with env vars in Vercel. */
export const GUEST_LIMITS = {
  /** Captures per visitor (IP address) per UTC day. */
  perVisitorPerDay: intEnv("GUEST_CAPTURES_PER_VISITOR_PER_DAY", 5),
  /** Captures by all guests together per UTC day, a hard ceiling on Firecrawl spend. */
  totalPerDay: intEnv("GUEST_CAPTURES_TOTAL_PER_DAY", 200),
};
