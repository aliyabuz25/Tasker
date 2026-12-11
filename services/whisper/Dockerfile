# Self-hosted speech-to-text for Leyla: OpenAI-compatible POST /v1/audio/transcriptions on faster-whisper.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
# CUDA libs come from the pip wheels (faster-whisper README); the host only needs the NVIDIA driver
ENV LD_LIBRARY_PATH=/usr/local/lib/python3.12/site-packages/nvidia/cublas/lib:/usr/local/lib/python3.12/site-packages/nvidia/cudnn/lib \
    HF_HOME=/models PYTHONUNBUFFERED=1
COPY server.py ./
EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
