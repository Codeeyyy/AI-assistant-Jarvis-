import io
import os
import asyncio
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

import soundfile as sf
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from io import BytesIO

# ── Kokoro / ONNX environment tuning ─────────────────────────────────────
os.environ.setdefault("OMP_NUM_THREADS", "1")       # OpenMP threads - reduced to prevent saturation
os.environ.setdefault("INTRA_OP_NUM_THREADS", "1")  # ONNX intra‑op threads - single thread
os.environ.setdefault("INTER_OP_NUM_THREADS", "1")  # ONNX inter‑op threads
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # OpenBLAS threads
os.environ.setdefault("MKL_NUM_THREADS", "1")       # Intel MKL threads
# ──────────────────────────────────────────────────────────────────────────

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("tts")

# Model loading – imported here so the env vars take effect
from kokoro import kokoro

# Global voice (must match a voice key that Kokoro knows)
TTS_VOICE = os.environ.get("TTS_VOICE", "af_heart")  # example

# Preload the model once at startup
try:
    kokoro.load_model()
    logger.info("Kokoro model loaded successfully.")
except Exception as e:
    logger.error("Failed to load Kokoro model: %s", e)
    raise

# Thread pool for blocking inference calls
pool = ThreadPoolExecutor(max_workers=1)  # one inference at a time

app = FastAPI(title="Kokoro TTS Server")

class TTSRequest(BaseModel):
    text: str
    speed: float = 1.0

def _generate_speech(text: str, voice: str, speed: float) -> bytes:
    """Synchronous function to run Kokoro inference with CPU yielding."""
    # Split text into smaller chunks to allow CPU yielding
    words = text.split()
    if len(words) > 20:  # For long text, process in chunks
        chunks = []
        chunk_size = 20
        for i in range(0, len(words), chunk_size):
            chunk_text = " ".join(words[i:i + chunk_size])
            chunk_audio = kokoro.create(
                chunk_text,
                voice=voice,
                speed=speed,
                lang="en-us",
            )
            chunks.append(chunk_audio)
            # Yield CPU between chunks to prevent blocking
            time.sleep(0.01)
        
        # Concatenate all chunks
        audio = np.concatenate(chunks)
    else:
        audio = kokoro.create(
            text,
            voice=voice,
            speed=speed,
            lang="en-us",
        )
    
    # Kokoro returns a numpy array of samples (float32, range -1..1)
    buf = BytesIO()
    sf.write(buf, audio, samplerate=24000, format="WAV")
    buf.seek(0)
    return buf.read()

@app.post("/tts")
async def tts_endpoint(request: TTSRequest):
    """
    Generate speech audio from the given text.
    Runs the CPU‑intensive Kokoro inference in a background thread so the
    event loop remains responsive.
    """
    try:
        loop = asyncio.get_running_loop()
        wav_bytes = await loop.run_in_executor(
            pool,
            _generate_speech,
            request.text,
            TTS_VOICE,
            request.speed,
        )
        return Response(content=wav_bytes, media_type="audio/wav")
    except Exception as e:
        logger.error("TTS error: %s", e)
        raise HTTPException(status_code=500, detail="TTS generation failed")

@app.get("/health")
async def health():
    return {"status": "ok"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")
