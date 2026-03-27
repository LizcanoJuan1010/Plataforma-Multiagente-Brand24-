FROM python:3.12-slim

WORKDIR /app

# PyTorch CPU-only (ligero, sin CUDA ~150MB vs ~800MB)
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Railway/Render usan $PORT; default 8000
ENV PORT=8000

EXPOSE 8000

CMD uvicorn app:app --host 0.0.0.0 --port $PORT --workers 1
