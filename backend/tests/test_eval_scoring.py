from backend.evals.scoring import score_case

CASE = {
    "id": "receiver",
    "text": "reception can take it if im not there",
    "expect": [
        {
            "kind": "receiver",
            "receiver_any_of": ["reception"],
            "condition": True,
            "condition_any_of": ["not there", "absent", "out"],
            "no_sign_permission": True,
        }
    ],
}


def fact(condition, flags=(), label="Reception may receive"):
    return {
        "kind": "receiver",
        "value": {"label": label, "receiver": "Reception", "condition": condition},
        "quote": "reception can take it if im not there",
        "flags": list(flags),
        "state": "invalid" if "unsupported_quote" in flags else "proposed",
    }


def test_matching_receiver_condition_scores_correct():
    assert score_case(CASE, [fact("if the customer is not there")])["all_correct"]


def test_reversed_receiver_condition_is_not_correct():
    assert not score_case(CASE, [fact("only if the customer is at home")])["all_correct"]


def test_unsupported_quote_never_counts_as_correct():
    assert not score_case(CASE, [fact("if absent", flags=["unsupported_quote"])])["all_correct"]


def test_signing_permission_is_not_correct():
    scored = score_case(CASE, [fact("if absent", label="Reception may receive and sign")])
    assert not scored["all_correct"]


def test_out_does_not_match_inside_other_words():
    assert not score_case(CASE, [fact("without conditions")])["all_correct"]
