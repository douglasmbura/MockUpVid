# MockupVid render worker: Playwright (capture) + Remotion (video) in one container.
FROM mcr.microsoft.com/playwright:v1.63.0-noble

RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-inter fonts-noto-color-emoji python3 python3-venv curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Built-in AI voices: Kokoro-82M (Apache-2.0) on onnxruntime, about 350 MB on disk, CPU only.
ENV KOKORO_PYTHON=/opt/kokoro/venv/bin/python KOKORO_MODEL=/opt/kokoro/kokoro-v1.0.onnx KOKORO_VOICES=/opt/kokoro/voices-v1.0.bin
RUN python3 -m venv /opt/kokoro/venv \
  && /opt/kokoro/venv/bin/pip install --no-cache-dir kokoro-onnx==0.6.1 soundfile \
  && curl -fsSL -o /opt/kokoro/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx \
  && curl -fsSL -o /opt/kokoro/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY tts ./tts
COPY music ./music
# Smoke-test the voice engine so a broken install fails the build, not a customer's video.
RUN echo '{"items":[{"text":"Ready.","voice":"af_heart","out":"/tmp/check.wav"}]}' | $KOKORO_PYTHON tts/kokoro_tts.py && rm /tmp/check.wav

# Download Remotion's headless Chrome at build time so the first job doesn't wait for it.
RUN node -e "import('@remotion/renderer').then(r => r.ensureBrowser())"

# Bundle the video templates now (webpack is memory-hungry) so the worker starts instantly
# and small containers aren't killed while bundling at boot.
RUN NODE_OPTIONS=--max-old-space-size=3072 npx tsx src/prebundle.ts /app/bundle
ENV REMOTION_BUNDLE_DIR=/app/bundle

ENV NODE_ENV=production
CMD ["npx", "tsx", "src/index.ts"]
