from types import SimpleNamespace

from backend.app.ai.proposals import field_flags
from backend.app.services.driver_notes import driver_note, receiver_line

QUOTE = "leave it with the guard at gate 2, but he can't sign for it"
MESSAGE = SimpleNamespace(text="If I'm not at my desk " + QUOTE + ".", original_sent_at=None)
DRIVER = SimpleNamespace(shift_start=540, shift_end=1080)
RUN = SimpleNamespace(service_date="2026-11-27")


def flags(value, quote=QUOTE):
    return field_flags("receiver", value, quote, MESSAGE, DRIVER, RUN)


def test_driver_reads_the_signing_restriction_from_the_label():
    value = {"label": "Guard at gate 2 may receive but cannot sign", "receiver": "Guard"}
    assert "unsupported_signature" not in flags(value)
    confirmed = SimpleNamespace(kind="receiver", value=value, state="confirmed")
    assert "cannot sign" in driver_note([confirmed])


def test_restriction_kept_only_outside_the_rendered_line_is_blocked():
    value = {"label": "", "receiver": "Guard", "condition": "if customer is out"}
    assert "unsupported_signature" in flags(value)


def test_condition_is_added_when_the_label_states_none():
    value = {"label": "Reception may receive", "condition": "if the customer is absent"}
    assert receiver_line(value) == "Reception may receive — if the customer is absent"


def test_missing_condition_is_blocked():
    quote = "reception can take it if im not there"
    message = SimpleNamespace(text=quote, original_sent_at=None)
    value = {"label": "Reception may receive", "receiver": "Reception"}
    result = field_flags("receiver", value, quote, message, DRIVER, RUN)
    assert "missing_receiver_condition" in result
