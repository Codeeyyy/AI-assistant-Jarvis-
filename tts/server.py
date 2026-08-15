import io
import os
import soundfile as sf
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from kokoro_onnx import Kokoro
from pathlib import Path

# Config from environment (with sane defaults)
TTS_PORT = int(os.environ.get("TTS_PORT", "8000"))
TTS_VOICE = os.environ.get("TTS_VOICE", "am_liam")
HOST = os.environ.get("TTS_HOST", "127.0.0.1")

# Initialize FastAPI App
app = FastAPI(title="Jarvis Kokoro TTS Server")

# Get directory where server.py lives
SCRIPT_DIR = Path(__file__).parent

print("Loading Kokoro ONNX model into memory...")
kokoro = Kokoro(
    str(SCRIPT_DIR / "kokoro-v1.0.fp16.onnx"), 
    str(SCRIPT_DIR / "voices-v1.0.bin")
)
print("Model loaded successfully!")

# Request schema expected from JavaScript
class TTSRequest(BaseModel):
    text: str
    speed: float = 1.0  # Optional, default 1.0

@app.post("/tts")
async def generate_speech(request: TTSRequest):
    if not request.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    
    try:
        # Generate audio array using the configured voice
        samples, sample_rate = kokoro.create(
            request.text, 
            voice=TTS_VOICE, 
            speed=request.speed, 
            lang="en-us"
        )
        
        # Write WAV audio data directly to an in-memory buffer (No disk writes!)
        buffer = io.BytesIO()
        sf.write(buffer, samples, sample_rate, format="WAV")
        buffer.seek(0)
        
        # Return binary audio/wav stream to JavaScript
        return Response(content=buffer.read(), media_type="audio/wav")

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
async def health_check():
    return {"status": "online", "voice": TTS_VOICE}


# THIS BLOCK STARTS THE UVICORN SERVER
if __name__ == "__main__":
    print(f"Starting server on http://{HOST}:{TTS_PORT} ...")
    uvicorn.run(app, host=HOST, port=TTS_PORT)