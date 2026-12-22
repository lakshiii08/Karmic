"""Wage statement computation and persistence.

Everything here is deterministic: figures come only from recorded attendance,
piece-rate and overtime entries, the wage policy in force, and recorded
advances/deductions. No AI, no estimates.

``compute_figures`` is side-effect free so other read paths (for example the AI
explainer) can see the same current numbers a worker sees on the Earnings page
without writing a statement row. ``generate_statement`` additionally upserts the
cached statement row and records a TrustLedger event when the result changed.
"""
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.models.wage import WageStatement
from app.services import trust_ledger, wage_engine

# Guards the statement endpoint against unbounded date-range scans.
MAX_PERIOD_DAYS = 366


class InvalidPeriodError(ValueError):
    """The requested statement period is not a sensible calendar range."""


@dataclass(frozen=True)
class StatementFigures:
    """Deterministic wage figures for one worker and one inclusive date range."""

    worker_id: str
    period_start: date
    period_end: date
    days_present: int
    days_absent: int
    gross: Decimal
    overtime_pay: Decimal
    piece_rate_pay: Decimal
    advances_recovered: Decimal
    deductions_total: Decimal
    net: Decimal
    overtime_hours: Decimal
    policy_snapshot_ref: Optional[str]


def validate_period(period_start: date, period_end: date) -> None:
    if period_end < period_start:
        raise InvalidPeriodError("period_end must be on or after period_start")
    if (period_end - period_start).days + 1 > MAX_PERIOD_DAYS:
        raise InvalidPeriodError(f"A statement period cannot be longer than {MAX_PERIOD_DAYS} days")


async def compute_figures(
    db: AsyncSession,
    worker: User,
    period_start: date,
    period_end: date,
) -> StatementFigures:
    """Compute the wage figures for a worker and period without persisting anything."""
    validate_period(period_start, period_end)

    piece_entries = await wage_engine.get_piece_rate_entries(db, worker.id, period_start, period_end)
    overtime_hours = await wage_engine.get_overtime_hours(db, worker.id, period_start, period_end)
    deductions = await wage_engine.get_deductions_in_period(db, worker.id, period_start, period_end)
    full_days, half_days = await wage_engine.count_attendance_days(db, worker.id, period_start, period_end)
    days_absent = await wage_engine.count_absent_days(db, worker.id, period_start, period_end)

    policy_refs: list[str] = []

    # Gross (daily/half-day attendance pay) is driven by the site's daily policy.
    gross = Decimal("0")
    if worker.site_id:
        daily_policy = await wage_engine.get_active_wage_policy(db, worker.site_id, period_end, "daily")
        if daily_policy:
            gross = wage_engine.compute_daily_gross(full_days, half_days, daily_policy.base_rate)
            policy_refs.append(f"daily:{daily_policy.id}")

    piece_rate_pay = wage_engine.compute_piece_rate_pay([
        {"quantity": e.quantity, "rate_snapshot": e.rate_snapshot}
        for e in piece_entries
    ])

    # Overtime pay is driven by the site's hourly policy (rate and multiplier).
    overtime_pay = Decimal("0")
    if worker.site_id and overtime_hours > 0:
        hourly_policy = await wage_engine.get_active_wage_policy(db, worker.site_id, period_end, "hourly")
        if hourly_policy:
            overtime_pay = wage_engine.compute_overtime_pay(
                overtime_hours,
                hourly_policy.base_rate,
                hourly_policy.overtime_multiplier,
            )
            policy_refs.append(f"hourly:{hourly_policy.id}")

    advances_recovered = sum((d.amount for d in deductions if d.linked_advance_id), Decimal("0"))
    deductions_total = sum((d.amount for d in deductions if not d.linked_advance_id), Decimal("0"))
    net = wage_engine.compute_net(gross, overtime_pay, piece_rate_pay, advances_recovered, deductions_total)

    return StatementFigures(
        worker_id=worker.id,
        period_start=period_start,
        period_end=period_end,
        days_present=full_days + half_days,
        days_absent=days_absent,
        gross=gross,
        overtime_pay=overtime_pay,
        piece_rate_pay=piece_rate_pay,
        advances_recovered=advances_recovered,
        deductions_total=deductions_total,
        net=net,
        overtime_hours=overtime_hours,
        policy_snapshot_ref=";".join(policy_refs) if policy_refs else None,
    )


async def _lock_statement(db: AsyncSession, worker_id: str, period_start: date, period_end: date) -> None:
    """Serialize concurrent generation of the same statement on PostgreSQL.

    Two overlapping requests (React StrictMode, a second tab) would otherwise
    both see "no row yet" and insert duplicates. The lock is held until the
    surrounding transaction ends. Other dialects rely on the unique constraint.
    """
    bind = db.get_bind()
    if bind.dialect.name == "postgresql":
        key = f"wage_statement:{worker_id}:{period_start.isoformat()}:{period_end.isoformat()}"
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})


async def generate_statement(
    db: AsyncSession,
    worker: User,
    period_start: date,
    period_end: date,
    signed_by: str,
) -> WageStatement:
    """Compute, upsert and (when the result changed) ledger-record a wage statement."""
    validate_period(period_start, period_end)
    await _lock_statement(db, worker.id, period_start, period_end)

    figures = await compute_figures(db, worker, period_start, period_end)

    # Tolerant read: if a legacy duplicate row exists, use the newest instead
    # of failing the request with MultipleResultsFound.
    existing = await db.execute(
        select(WageStatement)
        .where(
            WageStatement.worker_id == worker.id,
            WageStatement.period_start == period_start,
            WageStatement.period_end == period_end,
        )
        .order_by(WageStatement.generated_at.desc())
    )
    statement = existing.scalars().first()

    changed = statement is None or any((
        statement.days_present != figures.days_present,
        statement.days_absent != figures.days_absent,
        statement.gross != figures.gross,
        statement.overtime_pay != figures.overtime_pay,
        statement.piece_rate_pay != figures.piece_rate_pay,
        statement.advances_recovered != figures.advances_recovered,
        statement.deductions_total != figures.deductions_total,
        statement.net != figures.net,
        statement.policy_snapshot_ref != figures.policy_snapshot_ref,
    ))

    if statement is None:
        statement = WageStatement(worker_id=worker.id, period_start=period_start, period_end=period_end)
        db.add(statement)

    if changed:
        statement.days_present = figures.days_present
        statement.days_absent = figures.days_absent
        statement.gross = figures.gross
        statement.overtime_pay = figures.overtime_pay
        statement.piece_rate_pay = figures.piece_rate_pay
        statement.advances_recovered = figures.advances_recovered
        statement.deductions_total = figures.deductions_total
        statement.net = figures.net
        statement.policy_snapshot_ref = figures.policy_snapshot_ref
        statement.generated_at = datetime.utcnow()

    await db.flush()
    await db.refresh(statement)

    if changed:
        await trust_ledger.append_ledger_entry(
            db=db,
            entity_type="wage_statement",
            entity_id=statement.id,
            event_type="WAGE_CALCULATED",
            payload={
                "worker_id": worker.id,
                "period_start": period_start.isoformat(),
                "period_end": period_end.isoformat(),
                "days_present": figures.days_present,
                "days_absent": figures.days_absent,
                "gross": str(figures.gross),
                "overtime_pay": str(figures.overtime_pay),
                "piece_rate_pay": str(figures.piece_rate_pay),
                "advances_recovered": str(figures.advances_recovered),
                "deductions_total": str(figures.deductions_total),
                "net": str(figures.net),
                "policy_snapshot_ref": figures.policy_snapshot_ref,
            },
            signed_by=signed_by,
        )

    return statement
