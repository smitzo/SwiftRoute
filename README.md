# SwiftRoute

Get the customer's answer without a phone call, and put only confirmed facts in front of the driver.

SwiftRoute is a fictional delivery operation. This application turns free-text customer replies into quoted proposals, lets staff confirm individual facts, and displays confirmed driver instructions. All example records are synthetic. It does not send external messages, optimize routes, or infer delivery completion.

## Local API

Requires Python 3.10 or newer.

```sh
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/uvicorn backend.app.main:app --reload --port 8000
```

Configure `OPENAI_API_KEY` and `OPENAI_MODEL` in the server environment to enable actual inference. Keep real secrets outside the repository and projects tree. Without model configuration, customer messages are preserved for explicitly labelled manual review. No predetermined output is presented as AI.

```sh
.venv/bin/ruff check backend
.venv/bin/pytest
docker compose up --build
```

The container uses a named volume for SQLite persistence. A hosted deployment needs durable storage and server-side model configuration; local tests do not establish hosted availability. `DATABASE_URL` can target a relational database; install the `postgres` extra for PostgreSQL.

Local product/task references in `docs/` and planning in `openspec/` are intentionally excluded from Git.
