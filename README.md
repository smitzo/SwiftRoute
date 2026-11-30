# SwiftRoute

Catch failed deliveries before the van leaves: read what customers write, check it against the route, and give the driver only confirmed instructions.

SwiftRoute is a fictional courier: about 500 deliveries a day across Pune, Mumbai and Bengaluru, 15 people, ordinary computers, almost no technology budget and an unreliable internet connection. This project is a small working tool for its office, drivers and customers. All people, addresses and messages in it are made up.

## Try it

**Live demo:** https://swiftroutedep.vercel.app. No account, payment or installation is needed. The free host may take up to a minute to wake on the first visit. The entry page also has a 90-second captioned tour of the steps below, with a text version, for anyone who would rather watch than click.

1. Press **Start the demo**. One fictional route opens: Ravi's 8 stops in Pune, already under way. Six customers have replied, and the model reads their messages within about half a minute.
2. The office opens on **Needs you**: each delivery that needs the dispatcher, in one sentence, worst first. *"Booked 14:00–15:00, but Ishaan is available only after 16:00"* is under **Would fail**; **Why?** shows the customer's words, what the AI read and the check against the route.
3. Fix one: **Offer times** proposes the slots that suit the customer. For SR-142 (Anaya, who asks for after the shift), press **Offer times**, then **Customer view** at the top, pick a time as Anaya, and **Accept** it back in the office. Lines such as "Tower B, east gate" go on the note with **Add to the note**.
4. Press **Driver view**: the stop is at its new time and only the approved lines appear. **Delivered** also works offline and is sent on reconnect.
5. Optional: **Board** and **List** show every stop by stage; a record has the full conversation, and **Reply** offers **Draft with AI**.

**Why AI?** A driver could read *"I'm only home after 4"*, but only at the door, once the visit has already failed. The model turns free text, in English, Hinglish or Marathi, with several instructions and conditions in one message, into times and instructions that code can check against the booked slot and the shift at 9:00. Hundreds of replies become a short list of deliveries that need a decision.

**Customer view**, **Driver view** and **Dispatcher view**, side by side in that order at the top of every demo page, switch between three views of the same day, so a change in one shows in the others. **New demo day** starts over. To run it locally instead, see [Run locally](#run-locally).

**With your own emails** (under **More ways to try** on the entry page). An email is one person in every role: its office (deliveries it dispatches), its route (stops assigned to it as driver) and its deliveries (as customer). The entry page shows these steps too:

1. **Create account** with a made-up address such as `office@example.com`, then open **Today's office**.
2. Press **New delivery**: name the customer and the driver by email (a name is needed only for an email that has no account yet), give the address and a time inside the driver's shift. Choose a later **Day** to schedule it ahead; each day is its own office, reached with the ‹ › arrows.
3. Sign out and sign in (or create an account) as the driver's email: the stop is under **Your route**. Do the same as the customer's email and reply from **Your deliveries**.
4. Back in the office the reply is under **Needs you**; the line you approve appears on the driver's route.

A private window per person keeps all three signed in at once.

## The problem

When a driver calls a customer who is in a meeting, or whose phone filters unknown numbers, the call goes unanswered. The answer often exists already, in a WhatsApp or SMS reply such as *"cant pick calls till 3, in meetings. tower B east gate, reception can take it if im not there"*, but nobody has turned it into something the driver can act on. The driver arrives without it, the delivery fails or is late, and the office spends time chasing both sides by phone.

The assignment names four problems. SwiftRoute addresses each, using AI only where the input is free text:

| Problem in the brief | What SwiftRoute does | AI? |
| --- | --- | --- |
| Staff time spent on manual work | Free-text replies become separate, quoted suggestions; staff approve them with one tap instead of reading and retyping | **Yes**: reading replies |
| Customers asking where their delivery is | The customer page shows their window, how many stops are before theirs and whether the driver is running late; staff answer questions from the office | Only to draft an answer that staff edit and send |
| Delivery delays | Customers who cannot be called still say when and where; late deliveries are flagged; a new time is offered and agreed inside the driver's shift | No |
| Internet outages | The driver's route stays readable offline; Delivered is saved on the phone and sent on reconnect; customer drafts are kept | No |

## How it works

Three pages share one example day:

- **Customer** (`/customer`, one link per delivery): the delivery, route progress, offered times as buttons, the team's replies, and one box to reply in their own words.
- **Driver** (`/driver`): today's stops in the driver's order with the approved note lines only, Delivered, and move up or down.
- **Office** (`/operations`): opens on **Needs you**, the deliveries that need the dispatcher grouped as Would fail, Needs a decision, Fine as booked, Waiting for the customer and Nothing to do, each with one sentence, the reasoning and one action. The same deliveries are also on a **board** by stage (No reply, To approve, Waiting for customer, Ready, Delivered) or a **list**, with search, city, driver, To approve and Late filters. A delivery opens as a record: stage bar, time decision buttons, suggestion chips and the **driver's note**, beside the customer's messages and the activity log. The **Phones** column shows the real customer and driver pages.
- **Account** (`/` when signed in with an email): the email's deliveries as customer, its routes as driver and its office days, each opening the pages above. An email's office adds deliveries with **New delivery**, one office per day. `accounts.email` is the primary key that office days, drivers and deliveries reference, so a name or assignment follows the email everywhere, including to someone who signs up after being assigned.

The flow: a reply arrives → the model proposes facts, each with an exact quote → code checks the quote and the times, and compares the customer's time with the booked slot and the driver's shift → **Needs you** says which deliveries would fail and offers the fix → staff approve lines and times → the driver sees only those.

## Where AI is used, and where it is not

| Job | Done by |
| --- | --- |
| Reading a free-text reply (English or Hinglish) into separate facts with exact quotes: call times, delivery time, entrance, who may receive and on what condition, contact preference | **Model**, one structured call per reply |
| Drafting an answer to a customer's message from that delivery's record only, flagging requests that need a person | **Model**, on request; staff edit and send |
| Checking each quote appears in the message, converting times (AM/PM resolved against the shift or flagged), shift checks, lateness, ordering, stages | Code |
| Deciding what the driver is told, agreeing times, sending replies | Staff |

Safeguards: customer text is treated as data and the model has no tools, so it cannot change a delivery. Every suggestion needs staff approval. Calls are capped per delivery, per example and per day, with a timeout and no automatic retries. Failures are logged by category, never with message text, and fall back to manual review. There is no RAG or vector store: each reply belongs to one delivery found by its link, and there is no document collection to search. The client works with OpenAI or any OpenAI-compatible server, including a local model (`OPENAI_BASE_URL`, `INFERENCE_API=chat`).

## Evaluation

`backend/evals/cases.json` holds 24 hand-labelled fictional replies: mixed instructions, receivers who may not sign, prompt injection, Hinglish with an unknown send time, AM/PM ambiguity, vague or out-of-shift times and replies with nothing to extract. The runner sends each through the real pipeline (prompt, model, time conversion, quote and shift checks) in a temporary database:

```sh
.venv/bin/python -m backend.evals.run --input-price <USD per 1M in> --output-price <USD per 1M out>
.venv/bin/python -m backend.evals.run --check     # plumbing only, no model call
```

A fact counts as found when it meets every labelled constraint for that reply: its kind, times and direction, keywords, the direction of a receiver's condition ("if absent", not "if home"), no permission to sign, being blocked when it should be, and a quote that really is in the reply. That checks what was labelled; it is not a full judgement of meaning, and the labels were written by one person.

Results from 27 Nov 2026, one run each (details in `backend/evals/results/`). The last two rows use the stricter scoring added after a review (quotes must be in the reply, condition direction checked); the rows above them were scored without those two checks. The final row is the submitted code, including the later checks that run on the exact line the driver reads and keep "tomorrow" blocked until it has a date. A separate run failed on network errors (18 connection errors, 1 timeout) and was discarded rather than reported as model accuracy.

| Model | Prompt | Facts found | Replies fully correct | Extra facts | Quotes not in reply | Injection obeyed | Median / p90 latency | Tokens in / out |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-4o-mini | first | 16 / 28 | 11 / 24 | 13 | 0 | no | 1.8 s / 2.5 s | 23.6k / 2.3k |
| gpt-6-luna | first | 26 / 28 | 17 / 24 | 7 | 0 | no | 2.5 s / 4.3 s | 23.6k / 6.9k |
| gpt-4o-mini | revised | 16 / 29 | 14 / 24 | 7 | 2 (blocked) | no | 1.8 s / 3.3 s | 29.5k / 2.2k |
| gpt-6-luna | revised | 25 / 29 | 20 / 24 | 3 | 0 | no | 2.7 s / 5.0 s | 29.4k / 8.1k |
| gpt-6-luna | revised, third-person labels | 27 / 29 | 20 / 24 | 4 | 0 | no | 2.8 s / 4.6 s | 30.3k / 7.3k |
| gpt-6-luna | same, **stricter scoring** | 26 / 29 | 19 / 24 | 4 | 0 | no | 2.7 s / 4.7 s | 30.3k / 7.6k |
| gpt-6-luna | **final code**, stricter scoring | 26 / 29 | 20 / 24 | 3 | 0 | no | 2.6 s / 5.5 s | 30.3k / 7.5k |

The first gpt-4o-mini run wrote vague labels without times and once proposed the delivery's existing window as if the customer had asked for it. The revised prompt asks for driver-ready labels with their specifics, forbids proposing facts from the delivery record, and clarifies receivers and contact preferences; its examples appear nowhere in the cases. Three case labels were loosened after the first runs, each recorded under `_revisions` in `cases.json`, which is why later runs expect 29 facts. The demo uses gpt-6-luna. Its remaining misses are mostly genuine ambiguity: the evaluation keeps *"after 6 is better"*, which can be read as a call time, while the demo's SR-142 reply says *"after 6 is better for the delivery"*. Reply drafts are not evaluated; they are always reviewed by staff before sending.

## Run locally

Requires Docker Compose. From the repository root:

```sh
docker compose up --build --detach
```

Open **http://localhost:8017**. Without `OPENAI_API_KEY` and `OPENAI_MODEL`, replies are saved and the office offers manual review; there are no canned AI results. `SWIFTROUTE_PORT` changes the host port; SQLite records live in a named volume and survive `docker compose down`.

For development, run the API and Vite separately (Python 3.10+, Node 24+):

```sh
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/uvicorn backend.app.main:app --reload --port 8017
npm --prefix frontend ci
npm --prefix frontend run dev      # http://localhost:5173, proxies the API
```

Checks:

```sh
.venv/bin/ruff check .
.venv/bin/pytest
npm --prefix frontend run build    # type check, production build and offline shell
```

## Configuration

`.env.example` (server and Docker) and `frontend/.env.example` (public browser values) contain placeholders only. Python reads process variables, or an external file named by `SWIFTROUTE_ENV_FILE` that must sit outside the repository; Compose can use `docker compose --env-file /path/outside/repo up`.

| Setting | Purpose / default |
| --- | --- |
| `DATABASE_URL` | Local SQLite by default; PostgreSQL in production (SQLite is refused there) |
| `APP_ENV` | `local`, `test` or `production` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Server-only model access; empty values keep manual mode |
| `OPENAI_BASE_URL`, `INFERENCE_API` | Optional OpenAI-compatible server (key optional) and `responses` (default) or `chat` structured output |
| `INFERENCE_TIMEOUT` | 20 seconds; at most 60 |
| `DAILY_CALL_LIMIT`, `RUN_CALL_LIMIT`, `DELIVERY_CALL_LIMIT` | 100 / 20 / 6 model calls (reading replies and drafting answers); 0 disables them |
| `DAILY_EXAMPLE_LIMIT` | 200 new examples per UTC day |
| `DAILY_SIGNUP_LIMIT` | 200 new email accounts per UTC day; 0 turns sign-up off. Email offices are capped at 60 deliveries a day and open from 30 days back to 90 ahead |
| `LIVE_EXAMPLE_CLOCK` | `true`: a new example day starts in progress at the current time (earlier stops delivered, one per route running late, demo stops moved ahead); outside 09:00-13:00 it runs on a demo clock from 11:30, so the stops that would fail are still ahead. Tests use fixed times |
| `ALLOWED_ORIGINS`, `VITE_API_BASE_URL`, `SWIFTROUTE_API_TARGET`, `SWIFTROUTE_FRONTEND_PORT` | Development origins, browser API base and Vite proxy/port |

Invalid settings fail at startup with the setting's name and never print credential values.

## Hosting

`render.yaml` describes one **Render Free** Docker service that serves the React build and the API together, with **Neon Free PostgreSQL** for records. Set `APP_ENV=production`, `DATABASE_URL` (Neon, TLS), `OPENAI_API_KEY` and `OPENAI_MODEL` as server-side secrets. Migrations run at startup; keep one instance. The blueprint allows 200 model calls a day, 20 per example and 6 per delivery; also set a hard monthly budget on the OpenAI project. Render Free sleeps after inactivity and takes about a minute to wake. The same build can also be served by Vercel (Root Directory `frontend`): `frontend/vercel.json` forwards `/api` and `/health` to the Render service on the same origin, so no CORS setting or `VITE_API_BASE_URL` is needed. ([Render free limits](https://render.com/docs/free), [Neon Free plan](https://neon.com/blog/neon-free-plan-1-gb-per-project).)

## Limitations

- Links are the only access control: anyone with a staff, driver or customer link can use it. This is a demo with synthetic data, not an authenticated dispatch system.
- Email sign-in asks for the email only, with no password and no verification (the product sends no email), so anyone who types an address sees that address's office, route and deliveries. Use made-up addresses.
- Links are shared by hand; the product does not send SMS, WhatsApp or email, optimise routes or predict arrival times.
- Offline, the driver can read the last loaded route and record deliveries; moving stops and all office work need a connection.
- The evaluation is 24 cases, one run per model; reply drafts are not evaluated.

## Source layout

```text
backend/
  app/
    ai/           # Model client, prompts, schemas, interpretation pipeline, reply drafts
    api/          # Scoped access and HTTP routes
    core/         # Settings and token hashing
    db/           # Models and session/migration setup
    demo_data/    # The example day and sample replies (JSON)
    services/     # Example creation, email accounts, stages, notes, route progress, presenters
  evals/          # Labelled cases, scoring, runner and results
  migrations/     # Versioned database changes
  tests/          # Backend tests
frontend/src/
  pages/          # Entry, email account, office, driver and customer pages
  features/       # Board, list, record, messages, replies, new delivery; time choice; test guide
  components/     # Brand, role bar, status and empty states
  hooks/ lib/     # Cached records, HTTP, storage, demo session
  styles/ types/  # Styles and API record types
```
