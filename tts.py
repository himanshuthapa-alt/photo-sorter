# Hindi text-to-speech service. Runs inside the container on 127.0.0.1:5002.
# GET /tts?t=<text>  ->  audio (mp3 from the neural voice, or wav from the offline backup)
#
# 1. Microsoft neural Hindi voice (Swara / Madhur) through the free edge-tts library. Needs internet.
#    Every sentence is saved to CACHE_DIR, so a phrase heard once keeps working offline.
# 2. If that fails (no internet), Piper's offline Hindi voice is used instead.
import asyncio, hashlib, io, os, threading, wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

EDGE_VOICE = os.environ.get("EDGE_VOICE", "hi-IN-SwaraNeural")
EDGE_RATE = os.environ.get("EDGE_RATE", "-8%")
CACHE_DIR = os.environ.get("CACHE_DIR", "/data/.voice-cache")
os.makedirs(CACHE_DIR, exist_ok=True)

try:
    import edge_tts
except ImportError:
    edge_tts = None

_piper = None
_piper_lock = threading.Lock()


def piper_wav(text: str) -> bytes:
    global _piper
    with _piper_lock:
        if _piper is None:
            from piper import PiperVoice
            _piper = PiperVoice.load(os.environ.get("VOICE", "/voices/hi.onnx"))
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            (_piper.synthesize_wav if hasattr(_piper, "synthesize_wav") else _piper.synthesize)(text, w)
        return buf.getvalue()


def edge_mp3(text: str) -> bytes:
    async def run():
        out = bytearray()
        async for chunk in edge_tts.Communicate(text, EDGE_VOICE, rate=EDGE_RATE).stream():
            if chunk["type"] == "audio":
                out.extend(chunk["data"])
        return bytes(out)
    data = asyncio.run(asyncio.wait_for(run(), timeout=15))
    if not data:
        raise RuntimeError("empty audio")
    return data


def speak(text: str):
    key = hashlib.sha1(f"{EDGE_VOICE}|{EDGE_RATE}|{text}".encode()).hexdigest()
    path = os.path.join(CACHE_DIR, key + ".mp3")
    if os.path.exists(path):
        with open(path, "rb") as f:
            return f.read(), "audio/mpeg"
    if edge_tts:
        try:
            data = edge_mp3(text)
            tmp = path + ".tmp"
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, path)
            return data, "audio/mpeg"
        except Exception as e:
            print("neural voice failed, using offline voice:", e, flush=True)
    return piper_wav(text), "audio/wav"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/health":
            self.send_response(200); self.end_headers(); self.wfile.write(b"ok"); return
        text = (parse_qs(u.query).get("t") or [""])[0].strip()[:600]
        if u.path != "/tts" or not text:
            self.send_response(400); self.end_headers(); return
        try:
            data, ctype = speak(text)
        except Exception as e:
            self.send_response(500); self.end_headers(); self.wfile.write(str(e).encode()); return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"Hindi voice ready: {EDGE_VOICE if edge_tts else 'Piper (offline)'} on 127.0.0.1:5002", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 5002), Handler).serve_forever()
