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

## Free demo hosting strategy

Use the included Render blueprint for one free Docker web service, with a Neon Free PostgreSQL database configured through `DATABASE_URL` (use its TLS connection string). The final image serves the built frontend and API together. Set `APP_ENV=production`, `OPENAI_API_KEY` and a supported structured-output `OPENAI_MODEL` in the hosting dashboard; never expose them as frontend variables. Production rejects local SQLite so a restart cannot silently erase the shared cases.

Render Free sleeps after inactivity and can take about a minute to wake; its local filesystem is ephemeral. Neon provides a free managed database within its current limits. These are demo tiers, not an uptime guarantee. Confirm quotas and account availability before promising seven-day access. [Render free-service limits](https://render.com/docs/free), [Neon Free plan](https://neon.com/blog/neon-free-plan-1-gb-per-project).

Hosting can remain within free tiers; OpenAI inference is a separate usage cost. The server caps calls per delivery, example and UTC day and disables automatic provider retries. Configure an appropriate model/account budget before public access. No remote resources have been created or deployed by these configuration files.
