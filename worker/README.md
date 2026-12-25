# MockupVid render worker

Turns a URL into a walkthrough video. It polls the `render_jobs` table in Supabase, then:

1. **Capture** (`src/capture.ts`): Playwright opens the site at real device sizes (desktop 1440×900 @2x,
   iPhone 390×844 @3x), dismisses cookie banners, scrolls to load lazy content, takes full-page
   screenshots and follows up to 2 header links, recording where each link sits.
2. **Voice-over and music** (optional, per job):
   - The app writes the script and the user approves it before the job is queued (`render_jobs.script`, a
     `VideoPlan`: length, scenes, pages; see `src/script.ts`).
   - `src/tts.ts` narrates it sentence by sentence with one of the 24 voices in `src/voices.ts`. Built in:
     [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0, runs on the CPU inside this container, no
     account needed). With `GOOGLE_TTS_API_KEY` or `ELEVENLABS_API_KEY` set, the matching studio voice is used
     instead (falls back to Kokoro if a call fails).
   - `src/schedule.ts` fits the voice-over and the page tour to exactly 15, 30 or 60 seconds. Captions are optional.
   - Background music comes from the curated library in `music/catalog.json` (Kevin MacLeod's FreePD tracks,
     CC0 public domain: commercial use, no credit needed). It loops, fades in and out, and dips under the voice.
3. **Render** (`src/remotion/`): Remotion animates those screenshots into a 1080p video with smooth
   scrolling, a moving cursor, click-zoom, page transitions, intro and outro. There are 4 flat
   styles (`clean`, `aurora`, `midnight`, `duo`), 3 styles with real 3-D devices (`duo3d`, `laptop3d`, `phone3d`)
   and 3 aspect ratios (16:9, 9:16, 1:1). The 3-D styles use three.js on the CPU (no GPU needed): about twice the
   render time of the flat ones and up to about 2 GB of memory. The device models (`scene3d.ts`, `screens3d.ts`) are
   copied in the web app's `src/lib/3d` for the screenshot mockups; edit both copies together.
4. **Export**: MP4 (H.264), a 12 fps GIF and a JPG poster are made with ffmpeg, then uploaded to the
   public `renders` storage bucket.

Requests to private networks are blocked (SSRF protection), and `URL_BLOCKLIST` can block extra domains.

## Deploy on Railway

1. In Railway: **New Project → Deploy from GitHub repo →** pick this repo.
2. In the service settings, set **Root Directory** to `worker`. Railway picks up `railway.json` and the Dockerfile.
   - `SUPABASE_URL`: the API URL `https://<project-ref>.supabase.co` (Supabase → Project Settings → API), not the dashboard link
   - `SUPABASE_URL`: your Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY`: the secret / service_role key
   - optional `GOOGLE_TTS_API_KEY`: Google Cloud Text-to-Speech, Chirp 3 HD voices (first 1 million characters a
     month free, then $30 per million). Enable the Cloud Text-to-Speech API and restrict the key to it.
   - optional `ELEVENLABS_API_KEY`: ElevenLabs voices (paid per character); wins over Google when both are set.
   - optional `RENDER_CONCURRENCY` (frames rendered in parallel, defaults to half the CPUs), `URL_BLOCKLIST`,
     `VOICE_SPEED` (default 1.0), `LIBRARY_SYNC=false` to skip the
     music/voice-sample import at start, `MUSIC_SOURCE_BASE` to import the catalog from another mirror
4. Pick at least **4 vCPU / 4 GB** (8 vCPU renders about twice as fast). One worker handles one job at a time;
   add replicas for more throughput.

## Music library and voice samples

On start the worker fills the `library` storage bucket and the `music_tracks` table (migration
`20261213120000_voiceover_music.sql`): it downloads each catalog track once, levels it to -18 LUFS, caps it at
4 minutes, and uploads it. It also records a short sample of every voice for the voice picker. This runs in the
background on the first start (a few minutes) and is skipped afterwards. To add a track, add an entry to
`music/catalog.json` and redeploy; delete an entry to hide the track.

## Local run

```sh
npm install
# Render a sample without Supabase (outputs to ./out):
CHROMIUM_PATH=/path/to/chrome npx tsx src/sample.ts https://example.com aurora 16:9
# With a voice-over, a local music file and captions (needs Kokoro: see the Dockerfile for the install):
CHROMIUM_PATH=/path/to/chrome npx tsx src/sample.ts https://example.com aurora 16:9 hannah ./song.mp3 captions
# Run the queue worker:
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm start
```

Remotion is free for individuals and companies of up to 3 people; larger companies need a
[Remotion company license](https://www.remotion.dev/license).
