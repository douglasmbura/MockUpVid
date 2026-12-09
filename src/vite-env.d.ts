/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  readonly VITE_PADDLE_CLIENT_TOKEN?: string;
  readonly VITE_PADDLE_ENVIRONMENT?: "sandbox" | "production";
  readonly VITE_PADDLE_PRICE_STARTER?: string;
  readonly VITE_PADDLE_PRICE_PREMIUM?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
