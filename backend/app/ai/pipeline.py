from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from backend.app.db.models import (
    CaseEvent,
    Delivery,
    InferenceBudget,
    InferenceCall,
    Message,
    Run,
    utcnow,
)
from backend.app.ai.prompt import SYSTEM_PROMPT, build_context
from backend.app.ai.proposals import prepare_facts

MANUAL_REASONS = {
    "not_configured": "OpenAI is not configured. Review this reply manually.",
    "limit_reached": "The configured inference limit was reached. Review this reply manually.",
    "unavailable": "Interpretation was unavailable. The original reply is saved for manual review.",
}


def interpret_message(app, message_id):
    settings = app.state.settings
    with app.state.sessions() as session:
        message = session.get(Message, message_id)
        if message is None or message.ai_state != "pending":
            return
        delivery = session.get(Delivery, message.delivery_id)
        if not settings.ai_configured:
            message.ai_state, message.ai_detail = "manual", MANUAL_REASONS["not_configured"]
            session.commit()
            return
        claimed = session.execute(
            update(Message)
            .where(Message.id == message.id, Message.ai_state == "pending")
            .values(ai_state="processing")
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
        session.add(InferenceCall(message_id=message_id, model=settings.openai_model))
        context = build_context(session, delivery, message)
        session.commit()

    # No database transaction remains open during the bounded external request.
    try:
        result = app.state.interpreter.interpret(SYSTEM_PROMPT, context)
    except Exception:
        # Provider errors may contain sensitive request details. Never return their raw text.
        result = None

    with app.state.sessions() as session:
        message = session.get(Message, message_id)
        delivery = session.get(Delivery, message.delivery_id)
        call = session.scalar(select(InferenceCall).where(InferenceCall.message_id == message_id))
        if result is None:
            message.ai_state, message.ai_detail = "manual", MANUAL_REASONS["unavailable"]
            call.state = "unavailable"
            kind = "interpretation_unavailable"
        else:
            session.add_all(prepare_facts(session, delivery, message, result.extraction))
            message.ai_state, message.ai_detail = "processed", None
            call.state = "completed"
            call.input_tokens, call.output_tokens = result.input_tokens, result.output_tokens
            call.latency_ms = result.latency_ms
            kind = "interpretation_proposed"
        session.add(
            CaseEvent(
                run_id=delivery.run_id,
                delivery_id=delivery.id,
                kind=kind,
                payload={"message_id": message_id, "model": settings.openai_model},
            )
        )
        session.commit()
