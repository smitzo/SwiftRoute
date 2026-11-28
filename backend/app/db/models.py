from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.db.session import Base


def new_id() -> str:
    return uuid4().hex


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Account(Base):
    """One person, keyed by email, whatever role they play: office, driver or customer.

    A dispatcher may name an email before its owner signs up; signed_up_at stays empty until
    that person signs up with it.
    """

    __tablename__ = "accounts"
    email: Mapped[str] = mapped_column(String(254), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    signed_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AccountSession(Base):
    __tablename__ = "account_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(ForeignKey("accounts.email"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Run(Base):
    __tablename__ = "runs"
    # One office per account and day; demo examples have no owner.
    __table_args__ = (Index("uq_run_owner_day", "owner_email", "service_date", unique=True),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    staff_token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    service_date: Mapped[str] = mapped_column(String(10))
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    calls_used: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    staff_name: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # Minutes added to the real clock for this example (demo clock outside working hours).
    clock_offset_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Set for an account's office day; empty for the one-click demo examples.
    owner_email: Mapped[str | None] = mapped_column(
        ForeignKey("accounts.email"), nullable=True, index=True
    )


class OfficeLink(Base):
    """A signed-in account's link to one of its office days, revoked when that session ends."""

    __tablename__ = "office_links"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    run_id: Mapped[str] = mapped_column(ForeignKey("runs.id"), index=True)
    session_hash: Mapped[str] = mapped_column(String(64), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Driver(Base):
    __tablename__ = "drivers"
    __table_args__ = (
        CheckConstraint("shift_start >= 0 AND shift_end <= 1440 AND shift_end > shift_start"),
        # An email drives at most one route per office day.
        Index("uq_driver_run_email", "run_id", "email", unique=True),
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    run_id: Mapped[str] = mapped_column(ForeignKey("runs.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    city: Mapped[str] = mapped_column(String(80))
    shift_start: Mapped[int] = mapped_column(Integer)
    shift_end: Mapped[int] = mapped_column(Integer)
    # Kept retrievable (like customer links) so staff can re-share the driver's link.
    access_token: Mapped[str | None] = mapped_column(String(80), unique=True, nullable=True)
    email: Mapped[str | None] = mapped_column(
        ForeignKey("accounts.email"), nullable=True, index=True
    )


class Delivery(Base):
    __tablename__ = "deliveries"
    __table_args__ = (
        UniqueConstraint("run_id", "reference"),
        CheckConstraint("status IN ('out_for_delivery', 'delivered')"),
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    run_id: Mapped[str] = mapped_column(ForeignKey("runs.id"), index=True)
    driver_id: Mapped[str] = mapped_column(ForeignKey("drivers.id"), index=True)
    reference: Mapped[str] = mapped_column(String(30))
    customer_name: Mapped[str] = mapped_column(String(80))
    address: Mapped[str] = mapped_column(String(240))
    neighborhood: Mapped[str] = mapped_column(String(80))
    customer_token: Mapped[str] = mapped_column(String(80), unique=True)
    planned_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    planned_end: Mapped[int | None] = mapped_column(Integer, nullable=True)
    accepted_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    accepted_end: Mapped[int | None] = mapped_column(Integer, nullable=True)
    position: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(24), default="out_for_delivery")
    offered_windows: Mapped[list] = mapped_column(JSON, default=list)
    clarification: Mapped[str | None] = mapped_column(Text, nullable=True)
    calls_used: Mapped[int] = mapped_column(Integer, default=0)
    customer_email: Mapped[str | None] = mapped_column(
        ForeignKey("accounts.email"), nullable=True, index=True
    )


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (UniqueConstraint("delivery_id", "submission_id"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    delivery_id: Mapped[str] = mapped_column(ForeignKey("deliveries.id"), index=True)
    submission_id: Mapped[str] = mapped_column(String(64))
    text: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(20))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    original_sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    ai_state: Mapped[str] = mapped_column(String(24), default="pending")
    ai_detail: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ai_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    handled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Fact(Base):
    __tablename__ = "facts"
    __table_args__ = (
        CheckConstraint("state IN ('proposed','confirmed','rejected','superseded','invalid')"),
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    delivery_id: Mapped[str] = mapped_column(ForeignKey("deliveries.id"), index=True)
    message_id: Mapped[str] = mapped_column(ForeignKey("messages.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    value: Mapped[dict] = mapped_column(JSON)
    quote: Mapped[str] = mapped_column(Text)
    flags: Mapped[list] = mapped_column(JSON, default=list)
    state: Mapped[str] = mapped_column(String(20), default="proposed")
    origin: Mapped[str] = mapped_column(String(20), default="openai")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Decision(Base):
    __tablename__ = "decisions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    fact_id: Mapped[str] = mapped_column(ForeignKey("facts.id"), index=True)
    action: Mapped[str] = mapped_column(String(20))
    previous_value: Mapped[dict] = mapped_column(JSON)
    new_value: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    reason: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class WindowRequest(Base):
    __tablename__ = "window_requests"
    __table_args__ = (
        CheckConstraint("start_minute >= 0 AND end_minute <= 1440 AND end_minute > start_minute"),
        CheckConstraint("state IN ('pending','accepted','declined','follow_up')"),
    )
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    delivery_id: Mapped[str] = mapped_column(ForeignKey("deliveries.id"), index=True)
    start_minute: Mapped[int] = mapped_column(Integer)
    end_minute: Mapped[int] = mapped_column(Integer)
    state: Mapped[str] = mapped_column(String(20), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CaseEvent(Base):
    __tablename__ = "case_events"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    run_id: Mapped[str] = mapped_column(ForeignKey("runs.id"), index=True)
    delivery_id: Mapped[str | None] = mapped_column(ForeignKey("deliveries.id"), nullable=True)
    kind: Mapped[str] = mapped_column(String(60))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class InferenceBudget(Base):
    __tablename__ = "inference_budgets"
    day: Mapped[str] = mapped_column(String(10), primary_key=True)
    used: Mapped[int] = mapped_column(Integer, default=0)


class InferenceCall(Base):
    __tablename__ = "inference_calls"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    message_id: Mapped[str] = mapped_column(ForeignKey("messages.id"), unique=True)
    model: Mapped[str] = mapped_column(String(100))
    state: Mapped[str] = mapped_column(String(24), default="started")
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)


class NoteLine(Base):
    """One line of the driver's note, approved from a suggestion or written by staff."""

    __tablename__ = "note_lines"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    delivery_id: Mapped[str] = mapped_column(ForeignKey("deliveries.id"), index=True)
    fact_id: Mapped[str | None] = mapped_column(ForeignKey("facts.id"), nullable=True)
    text: Mapped[str] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TeamReply(Base):
    """A reply the team sent to the customer; origin says whether staff edited an AI draft."""

    __tablename__ = "team_replies"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    delivery_id: Mapped[str] = mapped_column(ForeignKey("deliveries.id"), index=True)
    message_id: Mapped[str | None] = mapped_column(ForeignKey("messages.id"), nullable=True)
    text: Mapped[str] = mapped_column(Text)
    origin: Mapped[str] = mapped_column(String(20))
    # A holding answer ("we'll check and get back to you") leaves the message open.
    follow_up: Mapped[bool] = mapped_column(Boolean, default=False)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
