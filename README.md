# JARVIS

A private, self-hosted voice AI assistant that lives on a small Linux box. Wake word → speech-to-text → LLM (OpenRouter) → text-to-speech, with a suite of local tools for controlling the machine.

Run `node setup.js` to personalize it and `node setup.js --install` to fetch every dependency.

## What's new in v0.2.0-alpha

- **Stop / interrupt** — say the word (or hit `POST /stop`) and JARVIS cuts off mid-sentence: TTS playback is killed instantly, the LLM stream is aborted, and the partial reply is saved to history with a cancel note.
- **Live mode v1** — wake word and stop are wired over HTTP (`POST /wake`, `POST /stop` on :8765), so the assistant can run fully hands-free alongside the CLI.
- **Streaming hardening** — truncated or malformed tool calls no longer crash the turn; JARVIS now retries them with an error message, empty responses are discarded instead of polluting chat memory, and reasoning tokens are kept server-side instead of leaking into the stream.
- **Bigger output budget** — 32k output tokens with a dedicated thinking allowance, plus chunking rules so large files get written in safe pieces instead of one giant call.
- **Memory hygiene** — chat history is gitignored and auto-created by `setup.js`; corrupted empty messages from crashes are cleaned up automatically.

## Architecture

```
wake/       openwakeword wake-word listener (hey jarvis, alexa, hey_mycroft, …)
stt/        local STT server (NVIDIA Parakeet + SenseVoice for emotion) on :8001
tts/        local TTS server (Kokoro) on :8000
llm/        interactive CLI brain — DeepSeek via OpenRouter; ties everything together
vlm/        vision API call for image_understand
tools/      local tools (files, clipboard, screenshots, OCR, window focus, system control, search)
searxng/    local SearXNG instance for web search on :8888
```

Everything runs from `./start.fish`: it loads `.env`, brings up SearXNG, wake word, STT, and TTS in the background, then starts the interactive JARVIS CLI in the foreground.

## Requirements

- Linux with a microphone (PulseAudio/PipeWire)
- Node.js ≥ 20
- Python 3
- An [OpenRouter](https://openrouter.ai) API key
- Optional: `tesseract` (for local OCR), a vision-capable OpenRouter model

## Setup

```fish
git clone <repo> && cd <repo>

node setup.js              # interactive: your name, online date, coding dir
node setup.js --install    # npm deps, .venv, SearXNG, and all model files

# 1. edit .env — set OPEN_ROUTER_API_KEY (and tweak model / voice / wake word)
# 2. run it
./start.fish
```
**Bonus** -
 You can add a shortcut to run the command ```curl -s -X POST http://127.0.0.1:8765/wake ``` to replace open wake word if needed


`setup.js` generates:   

| File | Purpose |
|---|---|
| `.env` | all configuration (from `.env.example`) |
| `sysInstruction.txt` | JARVIS's personality and operating rules |
| `Memory/memory.json` | long-term memory (pinned facts, goals, projects, preferences) |

## Configuration (`.env`)

```
OPEN_ROUTER_API_KEY   your key (required)
LLM_MODEL             DeepSeek model on OpenRouter
VLM_MODEL             vision model for image_understand
TTS_VOICE             Kokoro voice id (default am_liam)
WAKE_WORD             one of: alexa, hey_mycroft, hey_jarvis, timer, weather
USER_NAME             used in tool descriptions and memory wording
```

See `.env.example` for the full list.

## Tools

JARVIS exposes local tools to the LLM: file create/edit/append/delete/move/search, clipboard, screen capture + OCR, active-window focus, notifications, process management, run `bash` scripts, system diagnostics, hardware control (volume/brightness/power), and web search. Screenshots and the selected text let it react to what you're looking at.

The Acer Predator hardware tools (fan + keyboard lighting) are guarded: they only activate when the `linuwu_sense` kernel module is present, and every path is overridable via `PREDATOR_*` env vars — on other machines they just return a clean "not supported" error.

## Memory

`Memory/memory.json` is created by `setup.js` and is the assistant's long-term store: pinned facts (injected every turn), goals, projects, facts, preferences, and notes. It's managed at runtime via the `memory` tool (save / update / delete / promote / recall) and stays entirely local.

## Privacy

- STT, TTS, wake-word, OCR, and web search are fully local.
- The LLM (chat + reasoning) is sent to OpenRouter.
- `image_understand` sends a screenshot to a vision API — JARVIS is told to confirm with you before reading private on-screen content.

## License

MIT — see [LICENSE](LICENSE).