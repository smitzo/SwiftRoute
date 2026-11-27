# SwiftRoute

Get the customer's answer without a phone call, and put only confirmed facts in front of the driver.

A small delivery desk for a fictional logistics operation. Customers reply naturally through a delivery link, or staff paste a reply from an existing channel. OpenAI proposes separate facts with exact source quotes. Staff confirm individual facts; drivers see only accepted instructions and retain control of their stop order. All example records are synthetic.

## Source layout

```text
backend/
  app/
    api/          # Scoped access, request dependencies and HTTP routes
    ai/           # OpenAI adapter, schemas, prompts and interpretation
    core/         # Server settings and token hashing
    db/           # Relational models and session/migration setup
    services/     # Example records and confirmed-record presentation
    main.py       # Application composition and static frontend serving
  migrations/     # Versioned database changes
  tests/          # Existing backend regressions
frontend/
  src/
    pages/        # Entry, customer and operations screens
    features/     # Review, driver list and window clarification
    components/   # Shared branding and status/empty states
    hooks/        # Browser state and cached records
    lib/          # HTTP, storage and formatting helpers
    styles/       # Shared foundations and workflow styles
    types/        # API record contracts
  scripts/        # Production offline-shell generation
```

## Run the application

Requires Docker Compose. From the repository root:

```sh
docker compose up --build --detach
```

Open **http://localhost:8017** and choose **Open delivery desk**. This creates eight fictional stops. Open a stop's **Customer page** in another window, submit a natural reply, then return to the desk to review it. Updates refresh periodically. **Driver stop list** shows confirmed notes and manual ordering. A delivery can only be completed through explicit driver-confirmation evidence.

`SWIFTROUTE_PORT` changes the host port. The container stores local SQLite records in a named volume. `docker compose down` stops the application while preserving that volume.

Set `OPENAI_API_KEY` and a supported structured-output `OPENAI_MODEL` in the server environment before starting the container to enable live interpretation. Keep real secrets outside the entire projects tree. Without a key and model, messages are saved and the desk clearly offers manual fact entry and review. There are no canned AI results.

## Development

Requires Python 3.10+ and Node 24+. Run the API and Vite in separate terminals:

```sh
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/uvicorn backend.app.main:app --reload --port 8017
```

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open http://localhost:5173. Vite proxies the API to port 8017. The production build is served by FastAPI from the same origin:

```sh
npm --prefix frontend run build
```

Restart the API after the first production build to mount the frontend. The offline shell is registered only in the production build, on HTTPS or localhost.

Available developer commands:

```sh
.venv/bin/ruff check backend
.venv/bin/pytest
npm --prefix frontend run typecheck
npm --prefix frontend run format
```

## Design boundaries

- Customer-requested times stay separate from accepted windows. Code rejects delivery windows outside the assigned driver shift.
- AI handles interpretation only: no tools, status changes, routing or generated outgoing messages. It makes at most one bounded provider attempt per message, with per-delivery, per-example and daily call limits.
- Original replies, exact evidence quotes and review decisions are persisted. Quote matching anchors evidence; staff still check meaning, dates and conditions.
- A reply never changes delivery completion or silently reorders the driver list. Confirmed receiver conditions remain in the driver note.
- Previously loaded confirmed records and local reply drafts survive outages. Shared-record changes require refresh and explicit resubmission; there is no background write queue.
- Delivery and staff links are scoped bearer capabilities for synthetic examples. Anyone with the relevant link can use it. This demo is not an authenticated production dispatch system.
- Sharing a link is manual. The product does not send SMS, WhatsApp or email, change phone spam filtering, optimize routes, or guarantee an arrival time.

Local product references in `docs/` and planning in `openspec/` are intentionally excluded from Git and Docker builds.

## Free demo hosting strategy

Use the included `render.yaml` blueprint for **one Render Free Docker web service**, with **Neon Free PostgreSQL** for durable records. The final image serves React and FastAPI together; there is no separate frontend deployment. Set these server-side values in the hosting dashboard:

- `APP_ENV=production`
- `DATABASE_URL`: the Neon PostgreSQL connection string with TLS enabled
- `OPENAI_API_KEY` and a supported structured-output `OPENAI_MODEL`

Production rejects SQLite because Render Free has an ephemeral filesystem. Schema migrations run at application startup. Keep one application instance for this demo; coordinated migrations are needed before scaling to multiple instances.

Render Free sleeps after inactivity and can take about a minute to wake. Neon provides a free managed database within its current limits. Confirm account availability and quotas before submission, keep both resources active for at least seven days, and check the public link in a private browser. These tiers are not an uptime guarantee. [Render free-service limits](https://render.com/docs/free), [Neon Free plan](https://neon.com/blog/neon-free-plan-1-gb-per-project).

Hosting can fit within free tiers; OpenAI inference is a separate usage cost. The blueprint caps attempts at 30 per UTC day, 12 per example and 4 per delivery, with automatic provider retries disabled. Choose an appropriate model and account budget before public access. Limits are configurable; reaching one preserves the reply for manual review.

No remote resources are created by building locally. Publishing and real-model verification remain separate steps.
