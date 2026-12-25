# MockupVid

Turn any website into device mockups (mobile, tablet, laptop, desktop) with automatic page navigation and PNG export.

**Stack:** Next.js 16 (App Router) on Vercel · Supabase (Auth + Postgres) · Paddle Billing · Firecrawl for captures · Tailwind + shadcn/ui.

## Local development

```sh
npm install
cp .env.example .env.local   # fill in the values
npm run dev                  # http://localhost:3000
npm test && npm run typecheck && npm run lint
```

## How it fits together

| Piece | Where |
| --- | --- |
| Marketing pages (server-rendered for SEO) | `src/app/page.tsx`, `src/app/pricing` |
| Website analysis (brief) and script writer | `src/app/api/analyze`, `src/app/api/script`, `src/lib/analyze.ts`, `src/lib/scriptwriter.ts` |
| Main tool: analyze, then screenshots or video (client) | `src/components/MockupTool.tsx` |
| Capture API (auth + monthly credits) | `src/app/api/capture`, `src/app/api/navigate`, `src/lib/firecrawl.ts` |
| Device screen sizes and capture viewports | `src/lib/devices.ts` |
| Sign-in (email magic link, Google) | `src/app/login`, `src/app/auth/*`, `src/proxy.ts` |
| Plans and limits | `src/lib/plans.ts` |
| Paddle checkout | `src/components/PricingPlans.tsx` |
| Paddle webhook → plan activation | `src/app/api/paddle/webhook`, `src/lib/billing.ts` |
| Billing portal | `src/app/api/billing/portal` |
| Database schema | `supabase/migrations/` |
| Promo videos: render worker (capture, script, voice-over, music, Remotion) | `worker/` (see `worker/README.md`) |
| Video steps: style, length, script, voice, music, review | `src/components/VideoMaker.tsx`, `src/components/video/`, `src/lib/plan.ts`, `src/lib/voices.ts` |

## Sign-in switch (guest mode)

Sign-in is **off** by default: anyone can use every feature without an account, and the
login, account and checkout screens are hidden. To stop abuse of the Firecrawl budget, guests are limited to
`GUEST_CAPTURES_PER_VISITOR_PER_DAY` captures per IP address (default 5) and `GUEST_CAPTURES_TOTAL_PER_DAY`
for all guests together (default 200), counted per UTC day. Limits are stored in `guest_usage`
(`supabase/migrations/20261209200000_guest_usage.sql`); if that migration hasn't been run, the app falls back
to weaker per-server counters.

To require sign-in and turn plans and payments on, set `NEXT_PUBLIC_AUTH_ENABLED=true` in Vercel and redeploy.

## Going live checklist

1. **Database:** run every file in `supabase/migrations/` in name order on the Supabase project (SQL editor or `supabase db push`). Newer Supabase projects need `20261211100000_table_grants.sql`, or every query fails with "permission denied". Open `/api/health` after deploying to check the setup.
2. **Auth:** in Supabase → Authentication → URL configuration, set the Site URL to the production domain and add
   `https://<domain>/auth/callback` to redirect URLs. Enable Google under Providers if you want Google sign-in.
3. **Vercel env vars:** set everything in `.env.example` (`NEXT_PUBLIC_*` names take priority over the old `VITE_*` ones).
   Set the Vercel framework preset to **Next.js**.
4. **Paddle:** create Starter and Premium prices; set a default payment link (your domain) under Checkout settings;
   create a client-side token and an API key; add a notification destination
   `https://<domain>/api/paddle/webhook` for `subscription.*` and `transaction.completed`, and copy its secret key
   into `PADDLE_WEBHOOK_SECRET`. Do this in sandbox first, then repeat in live and set `NEXT_PUBLIC_PADDLE_ENV=production`.
5. **Voice-over and music:** run `20261213120000_voiceover_music.sql`. In **Vercel**, set `ANTHROPIC_API_KEY` so Claude
   writes the business summary and the scripts (without it they come from Firecrawl's extraction and simple templates).
   On Railway, voices are free by default; for studio voices set `GOOGLE_TTS_API_KEY` (or `ELEVENLABS_API_KEY`). The worker
   fills the music library and voice samples on its first start; `/api/health` shows the track count.
6. **Firecrawl:** set `FIRECRAWL_API_KEY` in Vercel. The old public Supabase edge functions in `supabase/functions`
   are no longer used by the app and should be deleted or locked down so nobody can spend Firecrawl credits through them.
