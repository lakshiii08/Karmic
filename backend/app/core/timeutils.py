"""Business-calendar helpers.

Attendance and wage periods are calendar-date concepts ("worked on 22 Dec"),
so the server needs one explicit timezone to decide which date an instant
belongs to. Without it the PostgreSQL session timezone (or the host) silently
decides, and an aware timestamp such as ``2026-12-21T22:45:00Z`` is stored as
a different calendar date than the one the worker actually worked.

Stored attendance timestamps are *naive business-local wall-clock time*. The
date part of ``device_timestamp`` is the work date, which is what the wage
engine, the one-status-per-day rule and conflict detection all assume.
"""
from datetime import date, datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.core.config import settings

# A client clock or timezone slightly ahead of the business timezone must not
# be rejected, but dates further ahead than this are never legitimate work.
MAX_FUTURE_DAYS = 1


@lru_cache(maxsize=1)
def business_zone() -> ZoneInfo:
    """The configured IANA business timezone (default Asia/Kolkata)."""
    try:
        return ZoneInfo(settings.BUSINESS_TIMEZONE)
    except ZoneInfoNotFoundError as exc:
        raise RuntimeError(
            f"BUSINESS_TIMEZONE '{settings.BUSINESS_TIMEZONE}' is not a known IANA timezone "
            "(on Windows, install the 'tzdata' package)."
        ) from exc


def to_business_naive(value: datetime) -> datetime:
    """Return ``value`` as naive business-local wall-clock time.

    Aware timestamps are converted into the business timezone. Naive timestamps
    are taken to already be business-local, which is what the web client sends.
    """
    if value.tzinfo is None:
        return value
    return value.astimezone(business_zone()).replace(tzinfo=None)


def business_now() -> datetime:
    """Current business-local wall-clock time (naive)."""
    return datetime.now(business_zone()).replace(tzinfo=None)


def business_today() -> date:
    """Current business-local calendar date."""
    return business_now().date()


def ensure_not_future(day: date, field: str) -> date:
    """Reject work/transaction dates that are clearly in the future."""
    if day > business_today() + timedelta(days=MAX_FUTURE_DAYS):
        raise ValueError(f"{field} cannot be in the future")
    return day
