"""
Work log API endpoints - attendance, piece-rate, overtime.
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, and_, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.user import Device, User
from app.models.attendance import AttendanceEvent, PieceRateEntry, OvertimeEntry
from app.schemas.attendance import (
    AttendanceEventCreate, AttendanceEventResponse,
    PieceRateEntryCreate, PieceRateEntryResponse,
    OvertimeEntryCreate, OvertimeEntryResponse
)
from app.services import trust_ledger

router = APIRouter(prefix="/worklog", tags=["worklog"])

_ATTENDANCE_STATUS_EVENTS = {"check_in", "absent", "half_day", "leave"}


async def _validate_attendance_write(
    db: AsyncSession,
    current_user: User,
    event_data: AttendanceEventCreate,
) -> None:
    """Enforce site, device, and one-status-per-day rules for direct writes."""
    worker = await db.get(User, event_data.worker_id)
    if not worker or worker.role != "worker" or not worker.active:
        raise HTTPException(status_code=404, detail="Active worker not found")
    if worker.site_id != event_data.site_id:
        raise HTTPException(status_code=422, detail="Attendance site must match the worker's assigned site")

    # Workers can create only their own acknowledgement event. Supervisors and
    # admins create operational attendance statuses; no other role may write.
    if current_user.role == "worker":
        if event_data.event_type != "ack" or current_user.id != worker.id:
            raise HTTPException(status_code=403, detail="Workers may only acknowledge their own attendance")
    elif current_user.role == "supervisor":
        if current_user.site_id != worker.site_id:
            raise HTTPException(status_code=403, detail="Supervisors may only record attendance at their own site")
    elif current_user.role != "admin":
        raise HTTPException(status_code=403, detail="This role cannot record attendance")

    if event_data.device_id:
        device = await db.get(Device, event_data.device_id)
        if not device or device.user_id != current_user.id:
            raise HTTPException(status_code=422, detail="Attendance device is not registered to the authenticated user")

    if event_data.event_type in _ATTENDANCE_STATUS_EVENTS:
        day = event_data.device_timestamp.date()
        existing_stmt = select(AttendanceEvent.id).where(
            and_(
                AttendanceEvent.worker_id == event_data.worker_id,
                func.date(AttendanceEvent.device_timestamp) == day,
                AttendanceEvent.event_type.in_(_ATTENDANCE_STATUS_EVENTS),
            )
        ).limit(1)
        existing = await db.execute(existing_stmt)
        if existing.scalar_one_or_none():
            raise HTTPException(
                status_code=409,
                detail="Attendance status is already recorded for this worker on this date. Use the conflict workflow for corrections.",
            )


async def _authorize_worklog_history(db: AsyncSession, current_user: User, worker_id: str) -> None:
    """Workers see themselves; supervisors see only workers at their own site."""
    if current_user.role == "worker" and current_user.id != worker_id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.role == "supervisor":
        worker = await db.get(User, worker_id)
        if not worker or worker.site_id != current_user.site_id:
            raise HTTPException(status_code=403, detail="Access denied")


@router.post("/attendance", response_model=AttendanceEventResponse)
async def create_attendance_event(
    event_data: AttendanceEventCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Record attendance event (supervisor/admin only)."""
    await _validate_attendance_write(db, current_user, event_data)
    event = AttendanceEvent(
        worker_id=event_data.worker_id,
        site_id=event_data.site_id,
        recorded_by=current_user.id,
        device_id=event_data.device_id,
        client_event_id=event_data.client_event_id,
        event_type=event_data.event_type,
        device_timestamp=event_data.device_timestamp
    )

    db.add(event)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="An attendance event with this client_event_id was already recorded")
    await db.refresh(event)

    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="attendance",
        entity_id=event.id,
        event_type="WORK_LOG_ACKNOWLEDGED" if event.event_type == "ack" else "WORK_LOG_SUBMITTED",
        payload={
            "worker_id": event.worker_id,
            "site_id": event.site_id,
            "event_type": event.event_type,
            "device_timestamp": event.device_timestamp.isoformat()
        },
        signed_by=current_user.id,
        device_id=event_data.device_id,
        client_event_id=event_data.client_event_id
    )

    return AttendanceEventResponse.model_validate(event)


@router.get("/attendance/{worker_id}", response_model=List[AttendanceEventResponse])
async def get_attendance_events(
    worker_id: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get attendance events for a worker."""
    await _authorize_worklog_history(db, current_user, worker_id)

    stmt = select(AttendanceEvent).where(
        AttendanceEvent.worker_id == worker_id
    ).order_by(AttendanceEvent.device_timestamp.desc()).offset(skip).limit(limit)

    result = await db.execute(stmt)
    events = list(result.scalars().all())

    return [AttendanceEventResponse.model_validate(e) for e in events]


@router.post("/piece-rate", response_model=PieceRateEntryResponse)
async def create_piece_rate_entry(
    entry_data: PieceRateEntryCreate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Log piece-rate work (supervisor/admin only)."""
    entry = PieceRateEntry(
        worker_id=entry_data.worker_id,
        recorded_by=current_user.id,
        client_event_id=entry_data.client_event_id,
        task_type=entry_data.task_type,
        quantity=entry_data.quantity,
        rate_snapshot=entry_data.rate_snapshot,
        work_date=entry_data.work_date,
        verified_by=current_user.id
    )

    db.add(entry)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="A piece-rate entry with this client_event_id was already recorded")
    await db.refresh(entry)

    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="piece_rate",
        entity_id=entry.id,
        event_type="WORK_LOG_APPROVED",
        payload={
            "worker_id": entry.worker_id,
            "task_type": entry.task_type,
            "quantity": str(entry.quantity),
            "rate_snapshot": str(entry.rate_snapshot),
            "work_date": entry.work_date.isoformat()
        },
        signed_by=current_user.id,
        client_event_id=entry_data.client_event_id
    )

    return PieceRateEntryResponse.model_validate(entry)


@router.post("/overtime", response_model=OvertimeEntryResponse)
async def create_overtime_entry(
    entry_data: OvertimeEntryCreate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Log and approve overtime (supervisor/admin only)."""
    entry = OvertimeEntry(
        worker_id=entry_data.worker_id,
        client_event_id=entry_data.client_event_id,
        hours=entry_data.hours,
        work_date=entry_data.work_date,
        approved_by=current_user.id
    )

    db.add(entry)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="An overtime entry with this client_event_id was already recorded")
    await db.refresh(entry)

    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="overtime",
        entity_id=entry.id,
        event_type="WORK_LOG_APPROVED",
        payload={
            "worker_id": entry.worker_id,
            "hours": str(entry.hours),
            "work_date": entry.work_date.isoformat()
        },
        signed_by=current_user.id,
        client_event_id=entry_data.client_event_id
    )

    return OvertimeEntryResponse.model_validate(entry)


@router.get("/piece-rate/{worker_id}", response_model=List[PieceRateEntryResponse])
async def get_piece_rate_entries(
    worker_id: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get piece-rate entries for a worker."""
    await _authorize_worklog_history(db, current_user, worker_id)

    stmt = select(PieceRateEntry).where(
        PieceRateEntry.worker_id == worker_id
    ).order_by(PieceRateEntry.work_date.desc()).offset(skip).limit(limit)

    result = await db.execute(stmt)
    entries = list(result.scalars().all())

    return [PieceRateEntryResponse.model_validate(e) for e in entries]


@router.get("/overtime/{worker_id}", response_model=List[OvertimeEntryResponse])
async def get_overtime_entries(
    worker_id: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get overtime entries for a worker."""
    await _authorize_worklog_history(db, current_user, worker_id)

    stmt = select(OvertimeEntry).where(
        OvertimeEntry.worker_id == worker_id
    ).order_by(OvertimeEntry.work_date.desc()).offset(skip).limit(limit)

    result = await db.execute(stmt)
    entries = list(result.scalars().all())

    return [OvertimeEntryResponse.model_validate(e) for e in entries]
