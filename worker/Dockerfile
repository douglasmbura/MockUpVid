# MockupVid render worker: Playwright (capture) + Remotion (video) in one container.
FROM mcr.microsoft.com/playwright:v1.63.0-noble

RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-inter fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

# Download Remotion's headless Chrome at build time so the first job doesn't wait for it.
RUN node -e "import('@remotion/renderer').then(r => r.ensureBrowser())"

ENV NODE_ENV=production
# Bundling the video templates needs more than Node's default heap on small containers.
ENV NODE_OPTIONS=--max-old-space-size=2048
CMD ["npx", "tsx", "src/index.ts"]
