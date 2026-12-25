"""Kokoro text-to-speech for the render worker.

Reads a JSON job from stdin: {"items": [{"text": "...", "voice": "af_heart", "lang": "en-us", "out": "/tmp/x.wav"}], "speed": 1.0}
and writes one 24 kHz WAV per item. Model files come from KOKORO_MODEL / KOKORO_VOICES
(downloaded into the image by the Dockerfile). Kokoro-82M is Apache-2.0 licensed.
"""

import json
import os
import sys

import soundfile as sf
from kokoro_onnx import Kokoro


def style(kokoro, name):
    """A voice name, or a weighted blend of voices like "af_heart:0.6+af_bella:0.4"."""
    if "+" not in name:
        return name
    parts = [p.split(":") for p in name.split("+")]
    return sum(kokoro.get_voice_style(v) * float(w) for v, w in parts)


def main() -> None:
    job = json.load(sys.stdin)
    model = os.environ.get("KOKORO_MODEL", "/opt/kokoro/kokoro-v1.0.onnx")
    voices = os.environ.get("KOKORO_VOICES", "/opt/kokoro/voices-v1.0.bin")
    kokoro = Kokoro(model, voices)
    speed = float(job.get("speed", 1.0))
    for item in job["items"]:
        lang = item.get("lang") or ("en-gb" if item["voice"][:1] == "b" else "en-us")
        samples, rate = kokoro.create(item["text"], voice=style(kokoro, item["voice"]), speed=speed, lang=lang)
        sf.write(item["out"], samples, rate)
        print(json.dumps({"out": item["out"], "seconds": len(samples) / rate}), flush=True)


if __name__ == "__main__":
    main()
