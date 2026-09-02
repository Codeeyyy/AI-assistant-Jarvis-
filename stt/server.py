import io
import math
import os
import subprocess
import time
from pathlib import Path

import numpy as np  # type: ignore[import-untyped]
import onnxruntime as ort  # type: ignore[import-untyped]
import sherpa_onnx  # type: ignore[import-untyped]
import sounddevice as sd  # type: ignore[import-untyped]
import soundfile as sf  # type: ignore[import-untyped]
import uvicorn  # type: ignore[import-untyped]
from fastapi import FastAPI, HTTPException, Request  # type: ignore[import-untyped]
from fastapi.middleware.cors import CORSMiddleware  # type: ignore[import-untyped]
from scipy import signal  # type: ignore[import-untyped]

# Set ONNX Runtime to use limited threads to prevent CPU saturation
os.environ["OMP_NUM_THREADS"] = str(max(1, os.cpu_count() // 4))
os.environ["OPENBLAS_NUM_THREADS"] = str(max(1, os.cpu_count() // 4))

app = FastAPI(title="Jarvis STT Parakeet Server")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

SCRIPT_DIR = Path(__file__).parent
PROJECT_DIR = SCRIPT_DIR.parent
MODEL_DIR = SCRIPT_DIR / "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8"
SENSE_VOICE_DIR = SCRIPT_DIR / "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17"

print("Loading Parakeet STT (English)...")

# NVIDIA Parakeet TDT 0.6B v2 (int8) - high accuracy, low hallucination
recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
    encoder=str(MODEL_DIR / "encoder.int8.onnx"),
    decoder=str(MODEL_DIR / "decoder.int8.onnx"),
    joiner=str(MODEL_DIR / "joiner.int8.onnx"),
    tokens=str(MODEL_DIR / "tokens.txt"),
    num_threads=max(1, os.cpu_count() // 4),  # Use 1/4 of available cores, leave room for Kokoro
    model_type="nemo_transducer",
)

print("Loading SenseVoice for emotion detection...")

# SenseVoice - used only for emotion detection alongside Parakeet
emotion_recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
    model=str(SENSE_VOICE_DIR / "model.int8.onnx"),
    tokens=str(SENSE_VOICE_DIR / "tokens.txt"),
    use_itn=True,
    num_threads=max(1, os.cpu_count() // 6),  # Use fewer threads for emotion detection
)

print("Loading Silero VAD...")

# Silero VAD for silence trimming
vad_session = ort.InferenceSession(str(SCRIPT_DIR / "silero_vad.onnx"))
vad_h = np.zeros((2, 1, 64), dtype=np.float32)
vad_c = np.zeros((2, 1, 64), dtype=np.float32)

TARGET_SR = 16000


def detect_emotion(samples):
    stream = emotion_recognizer.create_stream()
    stream.accept_waveform(TARGET_SR, samples)
    emotion_recognizer.decode_stream(stream)
    emotion = stream.result.emotion
    return emotion.strip("<>|") if emotion else "NEUTRAL"


def _play_sound(filename):
    try:
        subprocess.Popen(
            ["aplay", str(PROJECT_DIR / "sounds" / filename)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def trim_silence(audio, threshold=0.5, min_speech_ms=250, padding_ms=150):
    """Trim silence from audio using Silero VAD."""
    global vad_h, vad_c

    if len(audio) < 512:
        return audio

    vad_h = np.zeros((2, 1, 64), dtype=np.float32)
    vad_c = np.zeros((2, 1, 64), dtype=np.float32)

    chunk = 512
    sr = TARGET_SR
    min_speech_samples = int(sr * min_speech_ms / 1000)
    padding_samples = int(sr * padding_ms / 1000)
    probs = []

    for i in range(0, len(audio) - chunk + 1, chunk):
        frame = audio[i:i + chunk].reshape(1, -1).astype(np.float32)
        prob, vad_h, vad_c = vad_session.run(None, {
            "x": frame, "h": vad_h, "c": vad_c,
        })
        probs.append((i, float(prob[0][0])))

    in_speech = False
    speech_start = 0
    segments = []

    for pos, p in probs:
        if not in_speech and p >= threshold:
            in_speech = True
            speech_start = max(0, pos - padding_samples)
        elif in_speech and p < threshold:
            in_speech = False
            speech_end = min(len(audio), pos + chunk + padding_samples)
            if speech_end - speech_start >= min_speech_samples:
                segments.append((speech_start, speech_end))

    if in_speech:
        speech_end = min(len(audio), probs[-1][0] + chunk + padding_samples) if probs else len(audio)
        if speech_end - speech_start >= min_speech_samples:
            segments.append((speech_start, speech_end))

    if not segments:
        return audio

    return np.concatenate([audio[s:e] for s, e in segments])


async def record_audio(timeout_sec=30, silence_sec=1.5):
    """Record from microphone, auto-stop on silence via VAD."""
    import asyncio
    import queue as _queue

    _play_sound("beep-start.wav")

    frames: list[np.ndarray] = []
    q: _queue.Queue[np.ndarray | None] = _queue.Queue()
    speech_detected = False
    silent_chunks = 0
    chunk_size = 512
    silence_threshold = 0.5
    max_silent_chunks = int(silence_sec * TARGET_SR / chunk_size)

    vad_h_local = np.zeros((2, 1, 64), dtype=np.float32)
    vad_c_local = np.zeros((2, 1, 64), dtype=np.float32)

    def audio_callback(indata, frames_count, time_info, status):
        q.put_nowait(indata[:, 0].copy())

    stream = sd.InputStream(
        samplerate=TARGET_SR, channels=1, dtype="int16",
        blocksize=chunk_size, latency="low", callback=audio_callback,
    )

    def _blocking_record():
        nonlocal speech_detected, silent_chunks, vad_h_local, vad_c_local

        with stream:
            start_time = time.time()
            while True:
                try:
                    chunk = q.get(timeout=0.5)
                except _queue.Empty:
                    if time.time() - start_time > timeout_sec:
                        break
                    continue

                frames.append(chunk)

                chunk_f = chunk.astype(np.float32).reshape(1, -1) / 32768.0
                prob, vad_h_local, vad_c_local = vad_session.run(None, {
                    "x": chunk_f, "h": vad_h_local, "c": vad_c_local,
                })
                p = float(prob[0][0])

                if p >= silence_threshold:
                    speech_detected = True
                    silent_chunks = 0
                elif speech_detected:
                    silent_chunks += 1

                if speech_detected and silent_chunks >= max_silent_chunks:
                    break
                if time.time() - start_time > timeout_sec:
                    break
                
                # Yield CPU to prevent blocking other processes
                time.sleep(0.001)

    await asyncio.get_event_loop().run_in_executor(None, _blocking_record)

    _play_sound("beep-stop.wav")

    if not frames:
        return np.array([], dtype=np.float32)

    audio = np.concatenate(frames).astype(np.float32) / 32768.0
    return trim_silence(audio, threshold=silence_threshold)


@app.post("/transcribe")
async def transcribe_audio(request: Request):
    try:
        audio_bytes = await request.body()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty payload")

        samples, orig_sr = sf.read(io.BytesIO(audio_bytes), dtype="float32")

        # Stereo to Mono
        if samples.ndim > 1:
            samples = np.mean(samples, axis=1)

        # Polyphase Resample to 16 kHz
        if orig_sr != TARGET_SR:
            gcd = math.gcd(orig_sr, TARGET_SR)
            samples = signal.resample_poly(samples, TARGET_SR // gcd, orig_sr // gcd)

        raw_samples = np.ascontiguousarray(samples, dtype=np.float32)

        # Peak Normalize Volume (Boost quiet mic input) - ASR only.
        # Emotion detection uses the raw signal so amplitude cues are preserved.
        max_val = np.max(np.abs(samples))
        if max_val > 0:
            samples = (samples / max_val) * 0.9

        samples = np.ascontiguousarray(samples, dtype=np.float32)

        # Transcribe the full waveform (Parakeet handles silence/noise natively)
        stream = recognizer.create_stream()
        stream.accept_waveform(TARGET_SR, samples)
        recognizer.decode_stream(stream)

        return {
            "text": stream.result.text.strip(),
            "emotion": detect_emotion(raw_samples),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/record")
async def record_and_transcribe():
    try:
        tmp_dir = SCRIPT_DIR / "tmp"
        tmp_dir.mkdir(exist_ok=True)

        audio = await record_audio()

        if len(audio) < TARGET_SR * 0.3:
            _play_sound("beep-stop.wav")
            return {"text": "", "emotion": "NEUTRAL"}

        # Peak normalize for ASR
        max_val = np.max(np.abs(audio))
        if max_val > 0:
            audio_norm = (audio / max_val) * 0.9
        else:
            audio_norm = audio

        audio_norm = np.ascontiguousarray(audio_norm, dtype=np.float32)

        # Transcribe
        stream = recognizer.create_stream()
        stream.accept_waveform(TARGET_SR, audio_norm)
        recognizer.decode_stream(stream)

        return {
            "text": stream.result.text.strip(),
            "emotion": detect_emotion(audio),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    port = int(os.environ.get("STT_PORT", "8001"))
    host = os.environ.get("STT_HOST", "127.0.0.1")
    uvicorn.run(app, host=host, port=port)
