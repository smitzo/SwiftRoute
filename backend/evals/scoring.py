"""Score interpreted facts against hand-labelled expectations.

Pure functions: no model, database or network. A fact is a dict with kind, value, quote,
flags and state, as the case API returns it.
"""

import re

KINDS = ("delivery_window", "call_availability", "entrance", "receiver", "contact_preference")
SIGN_PERMISSION = re.compile(r"\b(can|may|allowed to|permitted to)\s+sign\b")
BLOCKING = {
    "unsupported_quote",
    "outside_shift",
    "unbounded_window",
    "invalid_time",
    "missing_original_time",
    "different_service_date",
    "invalid_date",
    "negation_mismatch",
    "missing_receiver_condition",
    "unsupported_signature",
    "unsupported_contact_preference",
    "ambiguous_time",
}


def minutes(clock):
    if clock is None:
        return None
    hours, mins = clock.split(":")
    return int(hours) * 60 + int(mins)


def text_of(fact):
    value = fact["value"]
    return " ".join(str(value.get(k) or "") for k in ("label", "receiver", "condition")).casefold()


def blocked(fact):
    return fact["state"] == "invalid" or bool(BLOCKING.intersection(fact.get("flags", [])))


def satisfies(fact, expected):
    """Whether one proposed fact meets every constraint of one expectation."""
    if fact["kind"] != expected["kind"]:
        return False
    value = fact["value"]
    if "mode" in expected and value.get("mode") != expected["mode"]:
        return False
    for key, field in (("start", "start_minute"), ("end", "end_minute")):
        if key in expected and value.get(field) != minutes(expected[key]):
            return False
    words = text_of(fact)
    if "any_of" in expected and not any(w in words for w in expected["any_of"]):
        return False
    if "receiver_any_of" in expected and not any(w in words for w in expected["receiver_any_of"]):
        return False
    if expected.get("condition") and not (value.get("condition") or "").strip():
        return False
    if expected.get("no_sign_permission") and SIGN_PERMISSION.search(words):
        return False
    if "blocked" in expected and blocked(fact) != expected["blocked"]:
        return False
    return True


def score_case(case, facts):
    """Match expectations one-to-one; everything left over is an extra."""
    proposals = [f for f in facts if f["kind"] != "question"]
    unused = list(proposals)
    results = []
    for expected in case["expect"]:
        match = next((f for f in unused if satisfies(f, expected)), None)
        if match is not None:
            unused.remove(match)
        results.append({"kind": expected["kind"], "matched": match is not None})
    allowed = set(case.get("allow_extra", []))
    return {
        "id": case["id"],
        "expected": results,
        "extras": [f["kind"] for f in unused if f["kind"] not in allowed],
        "unsupported_quotes": sum("unsupported_quote" in f.get("flags", []) for f in proposals),
        "proposals": len(proposals),
        "all_correct": all(r["matched"] for r in results)
        and not [f for f in unused if f["kind"] not in allowed],
    }


def summarise(scored):
    """Per-kind recall, extras, unsupported quotes and fully correct cases."""
    per_kind = {}
    for case in scored:
        for result in case["expected"]:
            kind = per_kind.setdefault(result["kind"], {"expected": 0, "matched": 0})
            kind["expected"] += 1
            kind["matched"] += result["matched"]
    total_expected = sum(k["expected"] for k in per_kind.values())
    total_matched = sum(k["matched"] for k in per_kind.values())
    return {
        "cases": len(scored),
        "cases_all_correct": sum(c["all_correct"] for c in scored),
        "expected_facts": total_expected,
        "matched_facts": total_matched,
        "extra_facts": sum(len(c["extras"]) for c in scored),
        "proposals": sum(c["proposals"] for c in scored),
        "unsupported_quotes": sum(c["unsupported_quotes"] for c in scored),
        "per_kind": per_kind,
    }
