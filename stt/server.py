import io
import os
import uvicorn
import math
import soundfile as sf
import numpy as np
from scipy import signal
from fastapi import FastAPI, Request, HTTPException
import sherpa_onnx
from pathlib import Path

app = FastAPI(title="Jarvis STT Parakeet Server")

SCRIPT_DIR = Path(__file__).parent
MODEL_DIR = SCRIPT_DIR / "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8"
SENSE_VOICE_DIR = SCRIPT_DIR / "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17"

print("Loading Parakeet STT (English)...")

# NVIDIA Parakeet TDT 0.6B v2 (int8) - high accuracy, low hallucination
recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
    encoder=str(MODEL_DIR / "encoder.int8.onnx"),
    decoder=str(MODEL_DIR / "decoder.int8.onnx"),
    joiner=str(MODEL_DIR / "joiner.int8.onnx"),
    tokens=str(MODEL_DIR / "tokens.txt"),
    num_threads=2,
    model_type="nemo_transducer",
)

print("Loading SenseVoice for emotion detection...")

# SenseVoice - used only for emotion detection alongside Parakeet
emotion_recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
    model=str(SENSE_VOICE_DIR / "model.int8.onnx"),
    tokens=str(SENSE_VOICE_DIR / "tokens.txt"),
    use_itn=True,
    num_threads=2,
)

def detect_emotion(samples):
    stream = emotion_recognizer.create_stream()
    stream.accept_waveform(TARGET_SR, samples)
    emotion_recognizer.decode_stream(stream)
    emotion = stream.result.emotion
    return emotion.strip("<>|") if emotion else "NEUTRAL"

TARGET_SR = 16000

@app.post("/transcribe")
async def transcribe_audio(request: Request):
    try:
        audio_bytes = await request.body()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty payload")

        samples, orig_sr = sf.read(io.BytesIO(audio_bytes), dtype='float32')
        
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

if __name__ == "__main__":
    port = int(os.environ.get("STT_PORT", "8001"))
    host = os.environ.get("STT_HOST", "127.0.0.1")
    uvicorn.run(app, host=host, port=port)