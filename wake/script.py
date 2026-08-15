import json
import os
import queue
import subprocess
import threading
import time
import urllib.request

import openwakeword
import sounddevice as sd
from openwakeword.model import Model

# ---------------------------------------------------------------------------
# CONFIG
# ---------------------------------------------------------------------------
THRESHOLD = float(os.environ.get("WAKE_THRESHOLD", "0.40"))
SAMPLE_RATE = 16000
CHUNK_SAMPLES = 1280        # 80 ms frame at 16 kHz
WAKE_URL = os.environ.get("WAKE_URL", "http://127.0.0.1:8765/wake")

# openwakeword only ships pretrained wake words. Check what is available:
#   python -c "import openwakeword; print(list(openwakeword.models.keys()))"
WAKE_WORD = os.environ.get("WAKE_WORD", "hey_jarvis").strip().lower()
if WAKE_WORD not in openwakeword.models:
    raise SystemExit(
        f"Wake word '{WAKE_WORD}' is not available. "
        f"Choose one of: {', '.join(openwakeword.models.keys())}"
    )

# ---------------------------------------------------------------------------
# MODEL
# ---------------------------------------------------------------------------
model = Model(
    wakeword_model_paths=[openwakeword.models[WAKE_WORD]["model_path"]]
)


# ---------------------------------------------------------------------------
# MIC SELECTION
# ---------------------------------------------------------------------------
def get_mic_source():
    out = subprocess.run(
        ["pactl", "list", "short", "sources"],
        capture_output=True, text=True, check=True,
    ).stdout
    for line in out.strip().splitlines():
        cols = line.split("\t")
        if len(cols) < 2:
            continue
        name = cols[1]
        if name.endswith(".monitor") or "bluez" in name:
            continue
        if "input" in name or "source" in name:
            return name
    return None


MIC = get_mic_source()
if MIC:
    subprocess.run(["pactl", "set-default-source", MIC], capture_output=True)
    subprocess.run(["pactl", "set-source-volume", MIC, "70%"], capture_output=True)


# ---------------------------------------------------------------------------
# WAKE EVENT NOTIFICATION (non-blocking POST)
# ---------------------------------------------------------------------------
def send_wake_event(score):
    payload = json.dumps({
        "event": "wake_word",
        "wakeword": WAKE_WORD,
        "score": round(float(score), 3),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "mic": MIC,
    }).encode()

    def _post():
        try:
            req = urllib.request.Request(
                WAKE_URL,
                data=payload,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                resp.read()
        except Exception as e:
            print(f"[wake-web] POST failed: {e}")

    threading.Thread(target=_post, daemon=True).start()


# ---------------------------------------------------------------------------
# LISTENING LOOP
# ---------------------------------------------------------------------------
def main():
    q = queue.Queue()

    def audio_callback(indata, frames, time_info, status):
        q.put(indata[:, 0].copy())

    print(f"🎙️  Listening on: {MIC or 'default source'} (Say '{WAKE_WORD.replace('_', ' ')}')")
    print(f"🔔  Wake events POSTed to: {WAKE_URL}\n")

    with sd.InputStream(
        samplerate=SAMPLE_RATE,
        channels=1,
        dtype="int16",
        blocksize=CHUNK_SAMPLES,
        latency="low",
        callback=audio_callback,
    ):
        while True:
            # Feed openwakeword exactly ONE 80 ms frame (1280 samples) per
            # predict() call. It is a stateful streaming model that builds
            # temporal context internally; feeding overlapping 2-frame
            # windows made it hear a stuttering [A+B],[B+C],[C+D] loop that
            # destroyed the acoustic features (scores dropped to ~0.05).
            frame = q.get()
            score = model.predict(
                frame
            ).get(f"{WAKE_WORD}_v0.1", 0.0)

            if score >= THRESHOLD:
                print(f"🎯 WAKE WORD DETECTED! (Confidence: {score:.2f})")
                send_wake_event(score)
                model.reset()  # prevent repeated triggers


if __name__ == "__main__":
    main()
