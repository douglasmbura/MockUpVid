# MockupVid

Turn any website into device mockups (mobile, tablet, laptop, desktop) with automatic page navigation and PNG export.

**Stack:** Next.js 16 (App Router) on Vercel · Supabase (Auth + Postgres) · Paystack · Firecrawl for captures · Tailwind + shadcn/ui.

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
| Capture API | `src/app/api/capture`, `src/app/api/navigate`, `src/lib/firecrawl.ts` |
| Device screen sizes and capture viewports | `src/lib/devices.ts` |
| Sign-in (email magic link, Google) | `src/app/login`, `src/app/auth/*`, `src/proxy.ts` |
| Plans, prices and limits | `src/lib/plans.ts` |
| Who has which plan (from payments), usage charging | `src/lib/entitlement.ts`, `src/lib/account.ts`, `src/lib/credits.ts` |
| Paystack checkout, return page and subscription page | `src/app/api/billing/*`, `src/lib/paystack.ts` |
| Paystack webhook: payments, renewals, refunds | `src/app/api/paystack/webhook`, `src/lib/billing.ts` |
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

## Plans and payments

- Allowances run month by month from the day someone paid (calendar months on Free). A 60-second video uses two.
  A failed video is given back.
- Cards renew by themselves. Paystack can't renew M-PESA, so it pays for one month or one year at a time.
- Each paid row in `payments` gives access until its `period_end`. A full refund in Paystack ends that access; also
  cancel the subscription there, or it will charge again.
- Moving to Premium starts a new period right away and stops the Standard subscription. Unused days aren't credited.
- **Changing a price:** edit `src/lib/plans.ts`. Existing subscribers keep their old price. KES prices are set by hand.
- **Enterprise:** `update profiles set plan = 'enterprise', custom_videos = 500, custom_screenshots = 2000 where email = '...';`
- The mark on Free screenshots is drawn in the browser, so a determined user could remove it. Videos are marked on the server.

## Going live checklist

1. **Database:** run every file in `supabase/migrations/` in name order on the Supabase project (SQL editor or `supabase db push`). Newer Supabase projects need `20261211100000_table_grants.sql`, or every query fails with "permission denied". Open `/api/health` after deploying to check the setup.
2. **Auth:** in Supabase → Authentication → URL configuration, set the Site URL to the production domain and add
   `https://<domain>/auth/callback` to redirect URLs. Enable Google under Providers if you want Google sign-in.
3. **Vercel env vars:** set everything in `.env.example` (`NEXT_PUBLIC_*` names take priority over the old `VITE_*` ones).
   Set the Vercel framework preset to **Next.js**.
4. **Paystack:** run `20261226100000_paystack_plans.sql`. Set `PAYSTACK_SECRET_KEY` (and, if you generated one, `PAYSTACK_WEBHOOK_SECRET`)
   in Vercel, and `https://<domain>/api/paystack/webhook` as the webhook URL in Paystack. Do this with test keys first,
   then with live keys. The app creates the four subscription plans in Paystack by itself. Dollar prices need
   [international payments](https://support.paystack.com/en/articles/2130690) approved by Paystack; until then set
   `PAYSTACK_CARD_CURRENCY=KES`. Plans go on sale when `NEXT_PUBLIC_AUTH_ENABLED=true`.
5. **Voice-over and music:** run `20261213120000_voiceover_music.sql`. In **Vercel**, set `ANTHROPIC_API_KEY` so Claude
   writes the business summary and the scripts (without it they come from Firecrawl's extraction and simple templates).
   On Railway, voices are free by default; for studio voices set `GOOGLE_TTS_API_KEY` (or `ELEVENLABS_API_KEY`). The worker
   fills the music library and voice samples on its first start; `/api/health` shows the track count.
6. **Firecrawl:** set `FIRECRAWL_API_KEY` in Vercel. The old public Supabase edge functions in `supabase/functions`
   are no longer used by the app and should be deleted or locked down so nobody can spend Firecrawl credits through them.
