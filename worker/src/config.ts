/**
 * Turns whatever was pasted into SUPABASE_URL into the project's API URL.
 * Accepts https://<ref>.supabase.co, a dashboard link (supabase.com/dashboard/project/<ref>/...),
 * a bare project ref, or a self-hosted http(s) URL. Returns an error message when it can't.
 */
export function normalizeSupabaseUrl(raw: string | undefined): { url: string; note?: string } | { error: string } {
  const value = (raw ?? "").trim().replace(/\/+$/, "");
  if (!value) return { error: "SUPABASE_URL is not set. Use https://<project-ref>.supabase.co (Supabase → Project Settings → API)." };

  if (/^[a-z0-9]{20}$/.test(value)) return { url: `https://${value}.supabase.co`, note: "SUPABASE_URL was a project ref; using the API URL." };

  const dashboard = value.match(/supabase\.com\/dashboard\/project\/([a-z0-9]{20})/);
  if (dashboard) {
    return {
      url: `https://${dashboard[1]}.supabase.co`,
      note: `SUPABASE_URL is a dashboard link; using https://${dashboard[1]}.supabase.co instead. Please update the variable.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(value.includes("://") ? value : `https://${value}`);
  } catch {
    return { error: `SUPABASE_URL "${value}" is not a URL. Use https://<project-ref>.supabase.co.` };
  }
  if (parsed.hostname === "supabase.com" || parsed.hostname.endsWith(".supabase.com")) {
    return { error: `SUPABASE_URL points at the Supabase website (${parsed.hostname}). Use https://<project-ref>.supabase.co.` };
  }
  return { url: parsed.origin };
}

/** Supabase errors from a wrong URL often have an empty message; show everything we have. */
export function describeError(error: { message?: string; code?: string; details?: string; hint?: string } | null | undefined): string {
  if (!error) return "unknown error";
  const parts = [error.message, error.code && `code ${error.code}`, error.details, error.hint].filter(Boolean);
  if (parts.length) return parts.join(" | ").slice(0, 300);
  return (JSON.stringify(error) || "unknown error").slice(0, 300);
}
