FROM node:24-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY backend ./backend
RUN pip install --no-cache-dir -r backend/requirements.lock '.[postgres]'
COPY --from=frontend /build/dist ./frontend/dist
EXPOSE 8000
CMD ["python", "-m", "backend.start"]
