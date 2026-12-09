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
| Capture tool (client) | `src/components/MockupTool.tsx` |
| Capture API (auth + monthly credits) | `src/app/api/capture`, `src/app/api/navigate`, `src/lib/firecrawl.ts` |
| Sign-in (email magic link, Google) | `src/app/login`, `src/app/auth/*`, `src/proxy.ts` |
| Plans and limits | `src/lib/plans.ts` |
| Paddle checkout | `src/components/PricingPlans.tsx` |
| Paddle webhook → plan activation | `src/app/api/paddle/webhook`, `src/lib/billing.ts` |
| Billing portal | `src/app/api/billing/portal` |
| Database schema | `supabase/migrations/` |

## Going live checklist

1. **Database:** run `supabase/migrations/*.sql` on the Supabase project (SQL editor or `supabase db push`).
2. **Auth:** in Supabase → Authentication → URL configuration, set the Site URL to the production domain and add
   `https://<domain>/auth/callback` to redirect URLs. Enable Google under Providers if you want Google sign-in.
3. **Vercel env vars:** set everything in `.env.example` (`NEXT_PUBLIC_*` names take priority over the old `VITE_*` ones).
   Set the Vercel framework preset to **Next.js**.
4. **Paddle:** create Starter and Premium prices; set a default payment link (your domain) under Checkout settings;
   create a client-side token and an API key; add a notification destination
   `https://<domain>/api/paddle/webhook` for `subscription.*` and `transaction.completed`, and copy its secret key
   into `PADDLE_WEBHOOK_SECRET`. Do this in sandbox first, then repeat in live and set `NEXT_PUBLIC_PADDLE_ENV=production`.
5. **Firecrawl:** set `FIRECRAWL_API_KEY` in Vercel. The old public Supabase edge functions in `supabase/functions`
   are no longer used by the app and should be deleted or locked down so nobody can spend Firecrawl credits through them.
