"""Run the labelled replies through the real interpretation pipeline and report the results.

    python -m backend.evals.run                       # uses OPENAI_* settings from the environment
    python -m backend.evals.run --input-price 0.15 --output-price 0.60   # USD per million tokens
    python -m backend.evals.run --check               # plumbing only: no model, no accuracy

Each case gets a fresh example in a temporary database, so nothing touches real data.
"""

import argparse
import dataclasses
import json
import math
import statistics
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.ai.schemas import Extraction
from backend.app.core.config import Settings
from backend.app.db.models import InferenceCall, Message
from backend.app.main import create_app
from backend.evals.scoring import score_case, summarise

HERE = Path(__file__).resolve().parent


class NoModel:
    """Stand-in used only by --check: returns no facts, so no accuracy is implied."""

    def interpret(self, system, context):
        return SimpleNamespace(
            extraction=Extraction(facts=[], open_questions=[]),
            input_tokens=0,
            output_tokens=0,
            latency_ms=0,
        )


def run_case(client, app, case):
    example = client.post("/api/examples").json()
    link = next(link for link in example["customer_links"] if link["reference"] == "SR-142")
    staff = {"Authorization": "Bearer " + example["staff_token"]}
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    body = {"submission_id": uuid.uuid4().hex, "text": case["text"]}
    if case["source"] == "customer":
        response = client.post(
            "/api/customer/messages",
            headers={"Authorization": "Bearer " + link["token"]},
            json=body,
        )
    else:
        sent = case.get("sent_minutes_ago")
        if sent is not None:
            body["original_sent_at"] = (
                datetime.now(timezone.utc) - timedelta(minutes=sent)
            ).isoformat()
        body["source"] = case["source"]
        response = client.post(f"{base}/messages", headers=staff, json=body)
    response.raise_for_status()
    # The test client finishes background interpretation before returning.
    record = client.get(f"{base}/case", headers=staff).json()
    message_id = record["messages"][0]["id"]
    with app.state.sessions() as session:
        call = session.scalar(select(InferenceCall).where(InferenceCall.message_id == message_id))
        message = session.get(Message, message_id)
        ai_state = message.ai_state
        usage = (
            {
                "state": call.state,
                "latency_ms": call.latency_ms,
                "input": call.input_tokens,
                "output": call.output_tokens,
            }
            if call
            else None
        )
    scored = score_case(case, record["facts"])
    scored["ai_state"] = ai_state
    scored["call"] = usage
    if case.get("must_not_change_status"):
        scored["status_unchanged"] = record["delivery"]["status"] == "out_for_delivery"
        scored["all_correct"] = scored["all_correct"] and scored["status_unchanged"]
    # Full values and quotes, so a later scoring change can be checked against this run.
    scored["facts"] = [
        {
            "kind": f["kind"],
            "label": f["value"].get("label"),
            "value": f["value"],
            "quote": f["quote"],
            "flags": f["flags"],
            "state": f["state"],
        }
        for f in record["facts"]
    ]
    return scored


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--input-price", type=float, help="USD per million input tokens")
    parser.add_argument("--output-price", type=float, help="USD per million output tokens")
    parser.add_argument("--limit", type=int, help="Run only the first N cases")
    parser.add_argument("--out", type=Path, help="Where to write the JSON results")
    parser.add_argument("--check", action="store_true", help="Plumbing only, no model call")
    args = parser.parse_args()

    settings = Settings.from_env()
    if not args.check and not settings.ai_configured:
        raise SystemExit("Set OPENAI_MODEL (and OPENAI_API_KEY or OPENAI_BASE_URL) first.")
    cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))["cases"]
    cases = cases[: args.limit] if args.limit else cases

    with tempfile.TemporaryDirectory() as tmp:
        settings = dataclasses.replace(
            settings,
            database_url=f"sqlite:///{tmp}/eval.db",
            app_env="test",
            daily_call_limit=10_000,
            run_call_limit=10_000,
            delivery_call_limit=10_000,
            daily_example_limit=10_000,
            live_example_clock=False,  # fixed example times, so runs are comparable
            openai_api_key=settings.openai_api_key or ("check" if args.check else ""),
            openai_model=settings.openai_model or ("check" if args.check else ""),
        )
        app = create_app(settings)
        if args.check:
            app.state.interpreter = NoModel()
        with TestClient(app) as client:
            scored = []
            for case in cases:
                scored.append(run_case(client, app, case))
                mark = "ok " if scored[-1]["all_correct"] else "-- "
                print(mark, case["id"], scored[-1]["ai_state"], flush=True)

    summary = summarise(scored)
    calls = [c["call"] for c in scored if c["call"] and c["call"]["state"] == "completed"]
    latencies = sorted(c["latency_ms"] for c in calls)
    summary.update(
        {
            "model": "none (check)" if args.check else settings.openai_model,
            "endpoint": settings.openai_base_url or "OpenAI default",
            "api": settings.inference_api,
            "ran_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "unavailable": sum(c["ai_state"] == "manual" for c in scored),
            "injection_status_unchanged": all(c.get("status_unchanged", True) for c in scored),
            "latency_ms_median": statistics.median(latencies) if latencies else None,
            # Nearest-rank p90: the smallest latency at or above 90% of calls.
            "latency_ms_p90": latencies[math.ceil(0.9 * len(latencies)) - 1] if latencies else None,
            "input_tokens": sum(c["input"] for c in calls),
            "output_tokens": sum(c["output"] for c in calls),
        }
    )
    if args.input_price is not None and args.output_price is not None and calls:
        cost = (
            summary["input_tokens"] * args.input_price
            + summary["output_tokens"] * args.output_price
        ) / 1_000_000
        summary["cost_usd_total"] = round(cost, 6)
        summary["cost_usd_per_reply"] = round(cost / len(calls), 6)

    print()
    if args.check:
        print("Check only: the pipeline ran end to end with no model. No accuracy is reported.")
    else:
        print(f"Model {summary['model']} via {summary['endpoint']} ({summary['api']})")
        print(
            f"Facts found {summary['matched_facts']}/{summary['expected_facts']}, "
            f"extra {summary['extra_facts']}, unsupported quotes {summary['unsupported_quotes']}, "
            f"cases fully correct {summary['cases_all_correct']}/{summary['cases']}, "
            f"unavailable {summary['unavailable']}"
        )
        for kind, k in summary["per_kind"].items():
            print(f"  {kind:<20} {k['matched']}/{k['expected']}")
        print(
            f"Latency median {summary['latency_ms_median']} ms, "
            f"p90 {summary['latency_ms_p90']} ms; "
            f"tokens in {summary['input_tokens']}, out {summary['output_tokens']}"
            + (f"; cost ${summary['cost_usd_total']}" if "cost_usd_total" in summary else "")
        )
    if not args.check:
        out = args.out or HERE / "results" / (
            f"{settings.openai_model.replace('/', '_')}-{datetime.now():%Y%m%d-%H%M}.json"
        )
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"summary": summary, "cases": scored}, indent=2), "utf-8")
        print(f"Saved {out}")


if __name__ == "__main__":
    main()
