import logging
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from backend.app.ai.client import InferenceUnavailable
from backend.app.ai.prompt import SYSTEM_PROMPT, build_context
from backend.app.ai.proposals import prepare_facts
from backend.app.db.models import (
    CaseEvent,
    Delivery,
    InferenceBudget,
    InferenceCall,
    Message,
    Run,
    utcnow,
)
from backend.app.services.notes import aware

MANUAL_REASONS = {
    "not_configured": "OpenAI is not configured. Review this reply manually.",
    "limit_reached": "The configured inference limit was reached. Review this reply manually.",
    "unavailable": "Interpretation was unavailable. The original reply is saved for manual review.",
    "processing_failed": "The proposal could not be saved. Review this reply manually or retry.",
    "too_long": "This reply is longer than the interpretation limit. Review it manually.",
}
STALL_GRACE = timedelta(seconds=60)
# Logs carry identifiers, categories and usage only, never message text.
log = logging.getLogger("swiftroute.ai")


def is_stalled(message, settings) -> bool:
    claimed = aware(message.ai_claimed_at or message.received_at)
    return (
        message.ai_state in {"pending", "processing"}
        and claimed is not None
        and utcnow() - claimed > timedelta(seconds=settings.inference_timeout) + STALL_GRACE
    )


def is_retryable(message, settings) -> bool:
    # Without a configured model a manual reply stays manual, but a stalled one can still be
    # retried: the retry settles it as manual review instead of leaving it "reading" forever.
    return (message.ai_state == "manual" and settings.ai_configured) or is_stalled(
        message, settings
    )


def requeue_interrupted(app) -> list[str]:
    """Replies a restart interrupted, set back to pending (one instance: none still runs).

    Interpretation runs after the response, in the same process; a redeploy or a sleeping
    free host can stop it between "pending" and "processed". Called once at startup.
    """
    with app.state.sessions() as session:
        ids = list(
            session.scalars(
                select(Message.id).where(Message.ai_state.in_(("pending", "processing")))
            )
        )
        if ids:
            session.execute(
                update(Message)
                .where(Message.id.in_(ids), Message.ai_state == "processing")
                .values(ai_state="pending", ai_claimed_at=None)
            )
            session.commit()
            log.info("requeued interrupted interpretations count=%s", len(ids))
    return ids


def interpret_each(app, message_ids):
    for message_id in message_ids:
        try:
            interpret_message(app, message_id)
        except Exception:
            log.exception("interpretation failed message=%s", message_id)


def mark_manual(app, message_id, reason, call_state, claimed_at):
    with app.state.sessions() as session:
        owned = session.execute(
            update(Message)
            .where(
                Message.id == message_id,
                Message.ai_state == "processing",
                Message.ai_claimed_at == claimed_at,
            )
            .values(ai_state="manual", ai_detail=MANUAL_REASONS[reason])
        )
        if owned.rowcount != 1:
            return  # A newer attempt owns the message; the old result is obsolete.
        message = session.get(Message, message_id)
        delivery = session.get(Delivery, message.delivery_id)
        call = session.scalar(select(InferenceCall).where(InferenceCall.message_id == message_id))
        if call is not None:
            call.state = call_state
        session.add(
            CaseEvent(
                run_id=delivery.run_id,
                delivery_id=delivery.id,
                kind="interpretation_unavailable",
                payload={"message_id": message_id, "reason": call_state},
            )
        )
        session.commit()


def interpret_message(app, message_id):
    settings = app.state.settings
    with app.state.sessions() as session:
        message = session.get(Message, message_id)
        if message is None or message.ai_state != "pending":
            return
        delivery = session.get(Delivery, message.delivery_id)
        if delivery.status == "delivered":
            message.ai_state, message.ai_detail = (
                "manual",
                "Delivery completed before interpretation.",
            )
            session.commit()
            return
        if not settings.ai_configured:
            message.ai_state, message.ai_detail = "manual", MANUAL_REASONS["not_configured"]
            session.commit()
            return
        if len(message.text) > settings.max_message_length:
            message.ai_state, message.ai_detail = "manual", MANUAL_REASONS["too_long"]
            session.commit()
            return
        claimed_at = utcnow()
        claimed = session.execute(
            update(Message)
            .where(Message.id == message.id, Message.ai_state == "pending")
            .values(ai_state="processing", ai_claimed_at=claimed_at)
        )
        if claimed.rowcount != 1:
            session.rollback()
            return
        day = utcnow().date().isoformat()
        insert = pg_insert if session.bind.dialect.name == "postgresql" else sqlite_insert
        session.execute(insert(InferenceBudget).values(day=day, used=0).on_conflict_do_nothing())
        daily = session.execute(
            update(InferenceBudget)
            .where(InferenceBudget.day == day, InferenceBudget.used < settings.daily_call_limit)
            .values(used=InferenceBudget.used + 1)
        )
        run_limit = session.execute(
            update(Run)
            .where(Run.id == delivery.run_id, Run.calls_used < settings.run_call_limit)
            .values(calls_used=Run.calls_used + 1)
        )
        case_limit = session.execute(
            update(Delivery)
            .where(Delivery.id == delivery.id, Delivery.calls_used < settings.delivery_call_limit)
            .values(calls_used=Delivery.calls_used + 1)
        )
        if any(result.rowcount != 1 for result in (daily, run_limit, case_limit)):
            session.rollback()
            message = session.get(Message, message_id)
            message.ai_state, message.ai_detail = "manual", MANUAL_REASONS["limit_reached"]
            session.commit()
            return
        call = session.scalar(select(InferenceCall).where(InferenceCall.message_id == message_id))
        if call is None:
            session.add(InferenceCall(message_id=message_id, model=settings.openai_model))
        else:
            # A staff retry reuses the one call record per message; events keep the history.
            call.model, call.state = settings.openai_model, "started"
            call.input_tokens = call.output_tokens = call.latency_ms = 0
        context = build_context(session, delivery, message)
        session.commit()

    # No database transaction remains open during the bounded external request.
    try:
        result = app.state.interpreter.interpret(SYSTEM_PROMPT, context)
    except InferenceUnavailable as exc:
        # Provider errors may contain sensitive request details. Keep only the category.
        log.warning("interpretation unavailable message=%s category=%s", message_id, exc.category)
        mark_manual(app, message_id, "unavailable", exc.category, claimed_at)
        return
    except Exception:
        log.exception("interpretation failed unexpectedly message=%s", message_id)
        mark_manual(app, message_id, "unavailable", "unexpected", claimed_at)
        return
    log.info(
        "interpretation completed message=%s model=%s latency_ms=%s input=%s output=%s",
        message_id,
        settings.openai_model,
        result.latency_ms,
        result.input_tokens,
        result.output_tokens,
    )

    try:
        with app.state.sessions() as session:
            owned = session.execute(
                update(Message)
                .where(
                    Message.id == message_id,
                    Message.ai_state == "processing",
                    Message.ai_claimed_at == claimed_at,
                )
                .values(ai_state="processed", ai_detail=None)
            )
            if owned.rowcount != 1:
                return
            message = session.get(Message, message_id)
            delivery = session.get(Delivery, message.delivery_id)
            call = session.scalar(
                select(InferenceCall).where(InferenceCall.message_id == message_id)
            )
            if delivery.status == "delivered":
                message.ai_state, message.ai_detail = (
                    "manual",
                    "Delivery completed during interpretation.",
                )
                call.state = "obsolete"
                session.commit()
                return
            session.add_all(prepare_facts(session, delivery, message, result.extraction))
            message.ai_state, message.ai_detail = "processed", None
            call.state = "completed"
            call.input_tokens, call.output_tokens = result.input_tokens, result.output_tokens
            call.latency_ms = result.latency_ms
            session.add(
                CaseEvent(
                    run_id=delivery.run_id,
                    delivery_id=delivery.id,
                    kind="interpretation_proposed",
                    payload={"message_id": message_id, "model": settings.openai_model},
                )
            )
            session.commit()
    except Exception:
        log.exception("saving proposals failed message=%s", message_id)
        mark_manual(app, message_id, "processing_failed", "processing_failed", claimed_at)
