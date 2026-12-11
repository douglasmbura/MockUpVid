# MockupVid render worker

Turns a URL into a walkthrough video. It polls the `render_jobs` table in Supabase, then:

1. **Capture** (`src/capture.ts`): Playwright opens the site at real device sizes (desktop 1440×900 @2x,
   iPhone 390×844 @3x), dismisses cookie banners, scrolls to load lazy content, takes full-page
   screenshots and follows up to 2 header links, recording where each link sits.
2. **Render** (`src/remotion/`): Remotion animates those screenshots into a 1080p video with smooth
   scrolling, a moving cursor, click-zoom, page transitions, intro and outro. There are 4 styles
   (`clean`, `aurora`, `midnight`, `duo`) and 3 aspect ratios (16:9, 9:16, 1:1).
3. **Export**: MP4 (H.264), a 12 fps GIF and a JPG poster are made with ffmpeg, then uploaded to the
   public `renders` storage bucket.

Requests to private networks are blocked (SSRF protection), and `URL_BLOCKLIST` can block extra domains.

## Deploy on Railway

1. In Railway: **New Project → Deploy from GitHub repo →** pick this repo.
2. In the service settings, set **Root Directory** to `worker`. Railway picks up `railway.json` and the Dockerfile.
   - `SUPABASE_URL`: the API URL `https://<project-ref>.supabase.co` (Supabase → Project Settings → API), not the dashboard link
   - `SUPABASE_URL`: your Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY`: the secret / service_role key
   - optional `RENDER_CONCURRENCY` (browser tabs rendering frames in parallel; defaults to what the memory limit allows, 1 to 4), `URL_BLOCKLIST`
4. Pick at least **4 vCPU / 4 GB** (8 vCPU renders about twice as fast). One worker handles one job at a time;
   add replicas for more throughput.

## Local run

```sh
npm install
# Render a sample without Supabase (outputs to ./out):
CHROMIUM_PATH=/path/to/chrome npx tsx src/sample.ts https://example.com aurora 16:9
# Run the queue worker:
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm start
```

Remotion is free for individuals and companies of up to 3 people; larger companies need a
[Remotion company license](https://www.remotion.dev/license).
