"""Leyla Whisper: OpenAI-compatible speech-to-text on faster-whisper (GPU if present, else CPU)."""
import io, os, threading, time, logging
from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from faster_whisper import WhisperModel, decode_audio

log = logging.getLogger("whisper")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
MODEL = os.environ.get("WHISPER_MODEL", "large-v3")
DEVICE = os.environ.get("WHISPER_DEVICE", "auto")
ALLOWED = [l for l in os.environ.get("WHISPER_LANGS", "az,tr,ru,en").split(",") if l]
MAX_BYTES = 25 * 1024 * 1024

def load():
    tries = [("cuda", os.environ.get("WHISPER_COMPUTE", "float16"))] if DEVICE in ("auto", "cuda") else []
    tries.append(("cpu", "int8"))
    for dev, ct in tries:
        try:
            m = WhisperModel(MODEL, device=dev, compute_type=ct)
            log.info("loaded %s on %s (%s)", MODEL, dev, ct)
            return m, dev
        except Exception as e:  # no GPU / no CUDA libs → CPU
            log.warning("cannot load on %s: %s", dev, e)
    raise RuntimeError("model did not load")

model, device = load()
lock = threading.Lock()  # one GPU job at a time; short voice notes finish in seconds
app = FastAPI()

@app.get("/health")
def health():
    return {"ok": True, "model": MODEL, "device": device}

@app.get("/v1/models")
def models():
    return {"data": [{"id": MODEL, "object": "model"}]}

@app.post("/v1/audio/transcriptions")
async def transcriptions(file: UploadFile = File(...), model_name: str = Form("", alias="model"),
                         language: str = Form(""), prompt: str = Form(""), response_format: str = Form("json")):
    data = await file.read()
    if not data:
        raise HTTPException(400, {"error": {"message": "empty audio"}})
    if len(data) > MAX_BYTES:
        raise HTTPException(413, {"error": {"message": "audio too large"}})
    lang = language if language in ALLOWED else None
    t0 = time.time()
    try:
        audio = decode_audio(io.BytesIO(data), sampling_rate=16000)
    except Exception as e:
        raise HTTPException(400, {"error": {"message": f"cannot decode audio: {e}"}})
    with lock:
        if lang is None:
            # pick the most likely of the allowed languages (Azerbaijani is often heard as Turkish otherwise)
            _, _, probs = model.detect_language(audio)
            probs = dict(probs or [])
            lang = max(ALLOWED, key=lambda l: probs.get(l, 0.0))
        segs, info = model.transcribe(audio, language=lang, beam_size=5, vad_filter=True,
                                      initial_prompt=prompt[:600] or None, condition_on_previous_text=False)
        text = " ".join(s.text.strip() for s in segs).strip()
    log.info("%.1fs audio → %d chars in %.1fs (%s)", info.duration, len(text), time.time() - t0, lang)
    if response_format == "text":
        from fastapi.responses import PlainTextResponse
        return PlainTextResponse(text)
    return {"text": text, "language": lang, "duration": info.duration}
