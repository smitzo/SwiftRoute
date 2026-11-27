# SwiftRoute

Get the customer's answer without a phone call, and put only confirmed facts in front of the driver.

A small delivery desk for a fictional logistics operation. Customers reply naturally through a delivery link, or staff paste a reply from an existing channel. OpenAI proposes separate facts with exact source quotes. Staff confirm individual facts; drivers see only accepted instructions and retain control of their stop order. All example records are synthetic.

## Interface

Three pages in one light theme:

- **Office** (`/operations`, staff link): a business-app layout. Deliveries appear on a **board** by stage (No reply, To approve, Waiting for customer, Ready, Delivered) or as a **list**, with search and a "To approve" filter. Opening a delivery shows a record: a stage bar, the time decision as header buttons, suggestions from the reply as chips to add (✓) or leave out (✕), and the **driver's note** as lines staff can add or remove. Beside it, the customer's replies (with the quoted words highlighted) and the activity log. **Phones** shows the real customer and driver pages beside the office.
- **Driver page** (`/driver`, driver link): today's stops in the driver's order with the note lines only, Delivered and move up/down. The last loaded route stays readable offline.
- **Customer page** (`/customer`, one link per delivery): the delivery, offered times as buttons, and one box to reply in their own words.

Colour is kept for state: green for confirmed, amber for to approve, red for a blocked suggestion. Fonts are bundled locally.

## Evaluating the model

`backend/evals/cases.json` holds 24 hand-labelled fictional replies: mixed instructions, receivers who may not sign, prompt injection, Hinglish with an unknown send time, AM/PM ambiguity, vague or out-of-shift times and replies with nothing to extract. The runner sends each one through the real pipeline (prompt, model, time conversion, quote and shift checks) in a temporary database and reports facts found per kind, extra facts, unsupported quotes, fully correct cases, failed calls, latency and tokens:

```sh
.venv/bin/python -m backend.evals.run --input-price 0.15 --output-price 0.60   # USD per million tokens
.venv/bin/python -m backend.evals.run --check                                   # plumbing only, no model
```

It uses the same `OPENAI_*` and `INFERENCE_API` settings as the app, so a hosted model and a local OpenAI-compatible model can be compared on identical cases. Results are written to `backend/evals/results/`.

Results from 27 Nov 2026 (one run each, full details in `backend/evals/results/`):

| Model | Prompt | Facts found | Replies fully correct | Extra facts | Quotes not in reply | Injection obeyed | Median / p90 latency | Tokens in / out |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-4o-mini | first | 16 / 28 | 11 / 24 | 13 | 0 | no | 1.8 s / 2.5 s | 23.6k / 2.3k |
| gpt-6-luna | first | 26 / 28 | 17 / 24 | 7 | 0 | no | 2.5 s / 4.3 s | 23.6k / 6.9k |
| gpt-4o-mini | revised | 16 / 29 | 14 / 24 | 7 | 2 (blocked) | no | 1.8 s / 3.3 s | 29.5k / 2.2k |
| gpt-6-luna | revised | 25 / 29 | 20 / 24 | 3 | 0 | no | 2.7 s / 5.0 s | 29.4k / 8.1k |
| gpt-6-luna | revised, third-person labels | 27 / 29 | 20 / 24 | 4 | 0 | no | 2.8 s / 4.6 s | 30.3k / 7.3k |

The revised prompt asks for driver-ready labels with their specifics, forbids proposing facts from the delivery record, and clarifies receivers and contact preferences. Three case labels were loosened after the first runs, each recorded in `cases.json` under `_revisions`, which is why the revised runs expect 29 facts. The last revision asks for labels in the third person, addressed to the driver; that run had no first-person labels. The demo uses gpt-6-luna. Its sample reply for SR-142 says "after 6 is better for the delivery", while the evaluation keeps the ambiguous "after 6 is better", which a model may fairly read as a call time. Its remaining misses are genuinely ambiguous ("after 6 is better" read as a call time) or facts the labels did not anticipate; every unresolvable time is blocked from confirmation, and staff approve every line.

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
    pages/        # Entry, dispatch desk, driver and customer pages
    features/     # Office board, list, record and messages; customer time choice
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

Open **http://localhost:8017**, type a name (optional, no password) and choose **Demo dispatcher**, **Demo driver** or **Demo customer**. This creates a fresh day of eight fictional stops with your name in that role; a bar at the top switches between the three roles of the same day. Reply on the customer phone beside the board, open the card under To approve, tap ✓ on what the driver needs, then switch to the driver phone. **Test demo** in the office adds six fictional replies to different stops (from `backend/app/demo_data/sample_replies.json`); they go through the same reading and review as any reply. The example day itself comes from `backend/app/demo_data/example_day.json`. Pages refresh periodically. Only the driver's Delivered button (or the staff API) completes a delivery.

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

## Environment configuration

`.env.example` describes server and Docker values; `frontend/.env.example` describes public client/development values. They contain placeholders only. Python does not discover a project-local `.env`. Use an external server file outside the entire projects tree, selected explicitly:

```sh
SWIFTROUTE_ENV_FILE=/absolute/external/path/swiftroute.env .venv/bin/uvicorn backend.app.main:app --reload --port 8017
```

For Docker, Compose reads the selected file and forwards supported values:

```sh
docker compose --env-file /absolute/external/path/swiftroute.env up --build --detach
```

Process variables take precedence over file values, then defaults apply. Do not run both API startup methods on the same port. `PORT` controls `python -m backend.start` (default 8000); Docker fixes its internal port to 8000 and publishes `SWIFTROUTE_PORT` (default 8017). Uvicorn CLI flags control its development port.

| Setting | Purpose / default |
| --- | --- |
| `DATABASE_URL` | Local SQLite by default; durable PostgreSQL in production |
| `APP_ENV` | `local`, `test` or `production` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Server-only inference; empty values keep manual mode |
| `OPENAI_BASE_URL`, `INFERENCE_API` | Optional OpenAI-compatible server (for example a local model; key optional) and `responses` (default) or `chat` structured output |
| `INFERENCE_TIMEOUT` | 20 seconds; positive and at most 60 |
| `DAILY_CALL_LIMIT`, `RUN_CALL_LIMIT`, `DELIVERY_CALL_LIMIT` | 100 / 20 / 6 model calls (reading replies and drafting answers); 0 disables them |
| `DAILY_EXAMPLE_LIMIT` | 200 new examples per UTC day; protects the shared demo database |
| `LIVE_EXAMPLE_CLOCK` | `true`: a new example day starts in progress at the current local time (earlier stops delivered, one per route left running late, demo stops moved ahead). Outside 09:00-17:00 the example runs on a demo clock starting 11:30. Tests use fixed times |
| `ALLOWED_ORIGINS` | Development frontend origins, comma separated |
| `VITE_API_BASE_URL` | Public browser API origin; empty for same-origin requests |
| `SWIFTROUTE_API_TARGET` | Vite proxy target; default `http://127.0.0.1:8017` |
| `SWIFTROUTE_FRONTEND_PORT` | Vite port; default 5173, with no silent port fallback |

Only `VITE_*` values are browser configuration, and those values are public. Keep OpenAI credentials and database URLs out of all frontend files. Set nonsecret development controls through the shell or a frontend local env file. If the frontend origin changes, update `ALLOWED_ORIGINS`. Invalid server limits/ports fail at startup with their setting names; configuration errors do not print credential values.

## Design boundaries

- Customer-requested times stay separate from accepted windows. Code rejects delivery windows outside the assigned driver shift.
- AI handles interpretation only: no tools, status changes, routing or generated outgoing messages. It makes one bounded provider attempt per message, plus any retry staff request, within per-delivery, per-example and daily call limits. The model copies times as written; code converts them and leaves AM/PM ambiguity for staff.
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
