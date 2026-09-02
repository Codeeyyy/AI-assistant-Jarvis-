# Lets go :)
import io, os, asyncio, logging, time
from concurrent.futures import ThreadPoolExecutor
from typing import Optional
import soundfile as sf
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from io import BytesIO

# limit onnx threads so it doesnt eat all the cpu
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("INTRA_OP_NUM_THREADS", "1")
os.environ.setdefault("INTER_OP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("tts")

from kokoro_onnx import Kokoro
from pathlib import Path

SCRIPT_DIR = Path(__file__).parent

TTS_VOICE = os.environ.get("TTS_VOICE", "af_heart")

try:
    kokoro = Kokoro(str(SCRIPT_DIR / "kokoro" / "kokoro-v1.0.onnx"), str(SCRIPT_DIR / "kokoro" / "voices-v1.0.bin"))
    logger.info("Kokoro model loaded successfully.")
except Exception as e:
    logger.error("Failed to load Kokoro model: %s", e)
    raise

# one at a time otherwise it chokes
pool = ThreadPoolExecutor(max_workers=1)

app = FastAPI(title="Kokoro TTS Server")

class TTSRequest(BaseModel):
    text: str
    speed: float = 1.0

def _generate_speech(text: str, voice: str, speed: float) -> bytes:
    words = text.split()
    if len(words) > 20:  # split long text so it doesnt hang
        chunks = []
        chunk_size = 20
        for i in range(0, len(words), chunk_size):
            chunk_text = " ".join(words[i:i + chunk_size])
            samples, sample_rate = kokoro.create(
                chunk_text, voice=voice, speed=speed, lang="en-us",
            )
            chunks.append(samples)
            time.sleep(0.01)  # yield cpu between chunks
        
        audio = np.concatenate(chunks)
        sample_rate = sample_rate  # keep last sample_rate
    else:
        audio, sample_rate = kokoro.create(
            text, voice=voice, speed=speed, lang="en-us",
        )

    buf = BytesIO()
    sf.write(buf, audio, samplerate=sample_rate, format="WAV")
    buf.seek(0)
    return buf.read()

@app.post("/tts")
async def tts_endpoint(request: TTSRequest):
    try:
        loop = asyncio.get_running_loop()
        wav_bytes = await loop.run_in_executor(
            pool, _generate_speech,
            request.text, TTS_VOICE, request.speed,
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
