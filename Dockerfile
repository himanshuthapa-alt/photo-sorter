FROM python:3.11-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends nodejs curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir piper-tts edge-tts

# Hindi voice (female, "priyamvada") from the Piper voices collection
ARG VOICE_PATH=hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium
RUN mkdir -p /voices \
 && curl -fsSL -o /voices/hi.onnx      "https://huggingface.co/rhasspy/piper-voices/resolve/main/${VOICE_PATH}.onnx" \
 && curl -fsSL -o /voices/hi.onnx.json "https://huggingface.co/rhasspy/piper-voices/resolve/main/${VOICE_PATH}.onnx.json"

WORKDIR /app
COPY server.js index.html tts.py start.sh ./
RUN sed -i 's/\r$//' start.sh

ENV HOST=0.0.0.0 PORT=5177 TTS_URL=http://127.0.0.1:5002 VOICE=/voices/hi.onnx
EXPOSE 5177
CMD ["sh", "/app/start.sh"]
