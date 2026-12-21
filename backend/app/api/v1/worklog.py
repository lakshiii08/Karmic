"""
Work log API endpoints - attendance, piece-rate, overtime.
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.user import User
from app.models.attendance import AttendanceEvent, PieceRateEntry, OvertimeEntry
from app.schemas.attendance import (
    AttendanceEventCreate, AttendanceEventResponse,
    PieceRateEntryCreate, PieceRateEntryResponse,
    OvertimeEntryCreate, OvertimeEntryResponse
)
from app.services import trust_ledger

router = APIRouter(prefix="/worklog", tags=["worklog"])


@router.post("/attendance", response_model=AttendanceEventResponse)
async def create_attendance_event(
    event_data: AttendanceEventCreate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Record attendance event (supervisor/admin only)."""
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
    await db.flush()
    await db.refresh(event)
    
    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="attendance",
        entity_id=event.id,
        event_type=event.event_type,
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
    # Authorization check
    if current_user.role == "worker" and current_user.id != worker_id:
        raise HTTPException(status_code=403, detail="Access denied")
    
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
    await db.flush()
    await db.refresh(entry)
    
    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="piece_rate",
        entity_id=entry.id,
        event_type="created",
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
    await db.flush()
    await db.refresh(entry)
    
    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="overtime",
        entity_id=entry.id,
        event_type="approved",
        payload={
            "worker_id": entry.worker_id,
            "hours": str(entry.hours),
            "work_date": entry.work_date.isoformat()
        },
        signed_by=current_user.id,
        client_event_id=entry_data.client_event_id
    )
    
    return OvertimeEntryResponse.model_validate(entry)
