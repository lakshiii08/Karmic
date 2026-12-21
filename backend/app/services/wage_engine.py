"""
Wage Engine - Deterministic wage calculation functions.

CRITICAL: All wage computations must use Decimal for monetary values.
Never use float for money - this prevents rounding errors.
All functions are pure (no side effects, no AI, no randomness).
"""
from decimal import Decimal, ROUND_HALF_UP
from datetime import date
from typing import List, Dict
from sqlalchemy import select, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.attendance import AttendanceEvent, PieceRateEntry, OvertimeEntry
from app.models.wage import Advance, Deduction, WagePolicy
from typing import Optional


def round_money(value: Decimal) -> Decimal:
    """
    Round monetary value to 2 decimal places using ROUND_HALF_UP.
    
    Args:
        value: Decimal value to round
        
    Returns:
        Rounded decimal value
    """
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def compute_daily_gross(days_present: int, half_days: int, base_rate: Decimal) -> Decimal:
    """
    Compute gross pay from daily attendance.
    
    Args:
        days_present: Number of full days worked
        half_days: Number of half days worked
        base_rate: Daily base rate
        
    Returns:
        Gross pay amount
    """
    full_pay = Decimal(days_present) * base_rate
    half_pay = Decimal(half_days) * base_rate * Decimal("0.5")
    return round_money(full_pay + half_pay)


def compute_overtime_pay(hours: Decimal, hourly_rate: Decimal, multiplier: Decimal) -> Decimal:
    """
    Compute overtime pay.
    
    Args:
        hours: Number of overtime hours
        hourly_rate: Base hourly rate
        multiplier: Overtime multiplier (e.g., 1.5 for time-and-a-half)
        
    Returns:
        Overtime pay amount
    """
    return round_money(hours * hourly_rate * multiplier)


def compute_piece_rate_pay(entries: List[Dict]) -> Decimal:
    """
    Compute total piece-rate pay from entries.
    
    Args:
        entries: List of dicts with 'quantity' and 'rate_snapshot' keys
        
    Returns:
        Total piece-rate pay
    """
    total = Decimal("0")
    for entry in entries:
        quantity = Decimal(str(entry["quantity"]))
        rate = Decimal(str(entry["rate_snapshot"]))
        total += quantity * rate
    return round_money(total)


def compute_net(
    gross: Decimal,
    overtime_pay: Decimal,
    piece_rate_pay: Decimal,
    advances_recovered: Decimal,
    deductions_total: Decimal
) -> Decimal:
    """
    Compute net pay.
    
    Args:
        gross: Gross base pay
        overtime_pay: Overtime earnings
        piece_rate_pay: Piece-rate earnings
        advances_recovered: Advances recovered in this period
        deductions_total: Total deductions
        
    Returns:
        Net pay amount
    """
    total_earnings = gross + overtime_pay + piece_rate_pay
    total_deductions = advances_recovered + deductions_total
    return round_money(total_earnings - total_deductions)


def compute_outstanding_advance(amount: Decimal, recovered: Decimal) -> Decimal:
    """
    Compute outstanding advance balance.
    
    Args:
        amount: Original advance amount
        recovered: Amount recovered so far
        
    Returns:
        Outstanding balance (never negative)
    """
    outstanding = amount - recovered
    return round_money(max(Decimal("0"), outstanding))


async def count_attendance_days(
    db: AsyncSession,
    worker_id: str,
    period_start: date,
    period_end: date
) -> tuple[int, int]:
    """
    Count attendance days for a worker in a period.
    
    Args:
        db: Database session
        worker_id: Worker ID
        period_start: Period start date
        period_end: Period end date
        
    Returns:
        Tuple of (full_days, half_days)
    """
    # Query attendance events
    stmt = select(AttendanceEvent).where(
        and_(
            AttendanceEvent.worker_id == worker_id,
            AttendanceEvent.device_timestamp >= period_start,
            AttendanceEvent.device_timestamp < period_end
        )
    )
    result = await db.execute(stmt)
    events = result.scalars().all()
    
    # Count by event type
    full_days = sum(1 for e in events if e.event_type in ["check_in", "check_out"])
    half_days = sum(1 for e in events if e.event_type == "half_day")
    
    # Simplistic logic: pair of check_in/check_out = 1 day
    # This is a simplified version; real logic would need date grouping
    full_days = full_days // 2
    
    return (full_days, half_days)


async def get_piece_rate_entries(
    db: AsyncSession,
    worker_id: str,
    period_start: date,
    period_end: date
) -> List[PieceRateEntry]:
    """Get piece-rate entries for a worker in a period."""
    stmt = select(PieceRateEntry).where(
        and_(
            PieceRateEntry.worker_id == worker_id,
            PieceRateEntry.work_date >= period_start,
            PieceRateEntry.work_date < period_end,
            PieceRateEntry.verified_by.isnot(None)
        )
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_overtime_hours(
    db: AsyncSession,
    worker_id: str,
    period_start: date,
    period_end: date
) -> Decimal:
    """Get total approved overtime hours for a worker in a period."""
    stmt = select(OvertimeEntry).where(
        and_(
            OvertimeEntry.worker_id == worker_id,
            OvertimeEntry.work_date >= period_start,
            OvertimeEntry.work_date < period_end,
            OvertimeEntry.approved_by.isnot(None)
        )
    )
    result = await db.execute(stmt)
    entries = result.scalars().all()
    return sum((e.hours for e in entries), Decimal("0"))


async def get_advances_in_period(
    db: AsyncSession,
    worker_id: str,
    period_start: date,
    period_end: date
) -> List[Advance]:
    """Get advances given to a worker in a period."""
    stmt = select(Advance).where(
        and_(
            Advance.worker_id == worker_id,
            Advance.given_on >= period_start,
            Advance.given_on < period_end
        )
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_deductions_in_period(
    db: AsyncSession,
    worker_id: str,
    period_start: date,
    period_end: date
) -> List[Deduction]:
    """Get deductions applied to a worker in a period."""
    stmt = select(Deduction).where(
        and_(
            Deduction.worker_id == worker_id,
            Deduction.applied_on >= period_start,
            Deduction.applied_on < period_end
        )
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_active_wage_policy(
    db: AsyncSession,
    site_id: str,
    work_date: date
) -> Optional[WagePolicy]:
    """Get the active wage policy for a site on a specific date."""
    stmt = select(WagePolicy).where(
        and_(
            WagePolicy.site_id == site_id,
            WagePolicy.effective_from <= work_date,
            or_(
                WagePolicy.effective_to.is_(None),
                WagePolicy.effective_to >= work_date
            )
        )
    ).order_by(WagePolicy.effective_from.desc())
    
    result = await db.execute(stmt)
    return result.scalar_one_or_none()
