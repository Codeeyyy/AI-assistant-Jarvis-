import json, os, queue, subprocess, threading, time, urllib.request
from pathlib import Path

# limit onnx threads so wake word detection doesnt eat all the cpu
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("INTRA_OP_NUM_THREADS", "1")
os.environ.setdefault("INTER_OP_NUM_THREADS", "1")

import numpy as np  # type: ignore[import-untyped]
import sounddevice as sd  # type: ignore[import-untyped]
from livekit.wakeword import WakeWordModel  # type: ignore[import-untyped]

# config
THRESHOLD = float(os.environ.get("WAKE_THRESHOLD", "0.45"))
SAMPLE_RATE = 16000
CHUNK_SAMPLES = 1280        # 80 ms frame at 16 kHz
WAKE_URL = os.environ.get("WAKE_URL", "http://127.0.0.1:8765/wake")
SCRIPT_DIR = Path(__file__).parent

WAKE_WORD = os.environ.get("WAKE_WORD", "hey_jarvis").strip().lower()
model_path = os.environ.get("WAKE_MODEL", "")

if not model_path:
    models_dir = SCRIPT_DIR / "models"
    candidates = list(models_dir.glob(f"{WAKE_WORD}.onnx")) if models_dir.exists() else []
    if candidates:
        model_path = str(candidates[0])
    else:
        if models_dir.exists():
            all_onnx = list(models_dir.glob("*.onnx"))
            if all_onnx:
                model_path = str(all_onnx[0])
                WAKE_WORD = all_onnx[0].stem.lower()

if not model_path or not Path(model_path).exists():
    raise SystemExit(
        f"No wake word model found for '{WAKE_WORD}'.\n"
        f"Train one with: livekit-wakeword train <config.yaml>\n"
        f"Place the .onnx file in: {SCRIPT_DIR / 'models'}\n"
        f"Or set WAKE_MODEL=/path/to/model.onnx in .env"
    )

model = WakeWordModel(models=[model_path])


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
        "wakeword": WAKE_WORD,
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
            print(f"[wake-web] POST failed: {e}")

    threading.Thread(target=_post, daemon=True).start()


def main():
    q = queue.Queue()

    def audio_callback(indata, frames, time_info, status):
        q.put(indata[:, 0].copy())

    print(f"Listening on: {MIC or 'default source'} (Say '{WAKE_WORD.replace('_', ' ')}')")
    print(f"Wake events POSTed to: {WAKE_URL}\n")

    with sd.InputStream(
        samplerate=SAMPLE_RATE, channels=1, dtype="int16",
        blocksize=CHUNK_SAMPLES, latency="low", callback=audio_callback,
    ):
        # circular buffer instead of np.roll - way less cpu
        buf_size = SAMPLE_RATE * 2  # 2 seconds
        audio_buffer = np.zeros(buf_size, dtype=np.int16)
        write_pos = 0
        frames_since_predict = 0
        PREDICT_EVERY = 6  # predict every ~480ms instead of every 80ms frame

        while True:
            frame = q.get()
            frame_len = len(frame)

            # write in place, no shifting
            if write_pos + frame_len <= buf_size:
                audio_buffer[write_pos:write_pos + frame_len] = frame
            else:
                first = buf_size - write_pos
                audio_buffer[write_pos:] = frame[:first]
                audio_buffer[:frame_len - first] = frame[first:]
            write_pos = (write_pos + frame_len) % buf_size

            frames_since_predict += 1
            if frames_since_predict >= PREDICT_EVERY:
                frames_since_predict = 0
                scores = model.predict(audio_buffer)
                score = scores.get(WAKE_WORD, 0.0)

                if score >= THRESHOLD:
                    print(f"WAKE WORD DETECTED! (Confidence: {score:.2f})")
                    send_wake_event(score)

            time.sleep(0.001)  # yield cpu


if __name__ == "__main__":
    main()
