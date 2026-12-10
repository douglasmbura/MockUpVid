import type { NextConfig } from "next";

// The Vite app used VITE_* variable names. Fall back to them so existing Vercel
// settings keep working until they are renamed to the NEXT_PUBLIC_* names.
const env = (name: string, legacy?: string) => process.env[name] ?? (legacy ? process.env[legacy] : undefined) ?? "";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_SUPABASE_URL: env("NEXT_PUBLIC_SUPABASE_URL", "VITE_SUPABASE_URL"),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env("NEXT_PUBLIC_SUPABASE_ANON_KEY", "VITE_SUPABASE_PUBLISHABLE_KEY"),
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: env("NEXT_PUBLIC_PADDLE_CLIENT_TOKEN", "VITE_PADDLE_CLIENT_TOKEN"),
    NEXT_PUBLIC_AUTH_ENABLED: env("NEXT_PUBLIC_AUTH_ENABLED"),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: env("NEXT_PUBLIC_TURNSTILE_SITE_KEY"),
    NEXT_PUBLIC_PADDLE_ENV: env("NEXT_PUBLIC_PADDLE_ENV", "VITE_PADDLE_ENVIRONMENT"),
    NEXT_PUBLIC_PADDLE_PRICE_STARTER: env("NEXT_PUBLIC_PADDLE_PRICE_STARTER", "VITE_PADDLE_PRICE_STARTER"),
    NEXT_PUBLIC_PADDLE_PRICE_PREMIUM: env("NEXT_PUBLIC_PADDLE_PRICE_PREMIUM", "VITE_PADDLE_PRICE_PREMIUM"),
    // Canonical site URL: explicit setting, else the Vercel production domain, else the original deployment.
    NEXT_PUBLIC_SITE_URL:
      env("NEXT_PUBLIC_SITE_URL") ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
      "https://mock-up-vid-f8gw.vercel.app",
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
