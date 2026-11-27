FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY backend ./backend
RUN pip install --no-cache-dir -r backend/requirements.lock '.[postgres]'
EXPOSE 8000
CMD ["python", "-m", "backend.start"]
