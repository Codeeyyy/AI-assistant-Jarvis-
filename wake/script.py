# wake word detection using openwakeword
import json, os, queue, subprocess, threading, time, urllib.request
from pathlib import Path

import numpy as np
import sounddevice as sd
from openwakeword.model import Model

# config
THRESHOLD = float(os.environ.get("WAKE_THRESHOLD", "0.5"))
SAMPLE_RATE = 16000
CHUNK_SAMPLES = 1280        # 80 ms frame at 16 kHz
WAKE_URL = os.environ.get("WAKE_URL", "http://127.0.0.1:8765/wake")
SCRIPT_DIR = Path(__file__).parent

# find the hey_jarvis model bundled with openwakeword
OWW_MODELS = Path(__import__("openwakeword").__file__).parent / "resources" / "models"
MODEL_PATH = str(OWW_MODELS / "hey_jarvis_v0.1.onnx")

if not Path(MODEL_PATH).exists():
    raise SystemExit(f"openwakeword model not found at {MODEL_PATH}")

print("Loading openwakeword model...")
model = Model(wakeword_model_paths=[MODEL_PATH])
MODEL_KEY = list(model.models.keys())[0]  # "hey_jarvis_v0.1"
print(f"Model loaded: {MODEL_KEY}")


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


def send_wake_event(score):
    payload = json.dumps({
        "event": "wake_word",
        "wakeword": "hey jarvis",
        "score": round(float(score), 3),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "mic": MIC,
    }).encode()

    def _post():
        try:
            req = urllib.request.Request(
                WAKE_URL, data=payload,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3) as resp:
                resp.read()
        except Exception as e:
            print(f"[wake] POST failed: {e}")

    threading.Thread(target=_post, daemon=True).start()


def main():
    q = queue.Queue()

    def audio_callback(indata, frames, time_info, status):
        q.put(indata[:, 0].copy())

    print(f"Listening on: {MIC or 'default source'} (Say 'Hey Jarvis')")
    print(f"Wake events POSTed to: {WAKE_URL}\n")

    with sd.InputStream(
        samplerate=SAMPLE_RATE, channels=1, dtype="int16",
        blocksize=CHUNK_SAMPLES, latency="low", callback=audio_callback,
    ):
        frames_since_predict = 0
        PREDICT_EVERY = 3  # predict every ~240ms instead of every 80ms frame

        while True:
            frame = q.get()

            # still feed every frame to keep model state, but only check score periodically
            prediction = model.predict(frame)
            frames_since_predict += 1

            if frames_since_predict >= PREDICT_EVERY:
                frames_since_predict = 0
                score = prediction.get(MODEL_KEY, 0.0)
                if score >= THRESHOLD:
                    print(f"WAKE WORD DETECTED! (Confidence: {score:.2f})")
                    send_wake_event(score)

            time.sleep(0.001)  # yield cpu


if __name__ == "__main__":
    main()
