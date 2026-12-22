"""
Sync API endpoints - offline synchronization.
"""
from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.user import User
from app.schemas.sync import (
    SyncPushRequest, SyncPushResponse, SyncPullResponse,
    ConflictItemResponse, ConflictResolveRequest, SyncStatusResponse,
)
from app.services import sync_bridge

router = APIRouter(prefix="/sync", tags=["sync"])


@router.post("/push", response_model=SyncPushResponse)
async def push_sync(
    sync_data: SyncPushRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Push offline events from device to server.
    
    Handles idempotency and conflict detection.
    """
    results = []
    stats = {"applied": 0, "duplicates": 0, "conflicts": 0, "rejected": 0}
    
    for event in sync_data.events:
        result = await sync_bridge.push_event(
            db=db,
            device_id=str(sync_data.device_id),
            client_event_id=str(event.client_event_id),
            entity_type=event.entity_type,
            payload=event.payload,
            current_user=current_user,
            original_event_at=event.original_event_at,
            client_submitted_at=event.client_submitted_at,
            client_signature=event.client_signature,
        )
        
        results.append(result)
        status = result["status"]
        if status == "applied":
            stats["applied"] += 1
        elif status == "duplicate":
            stats["duplicates"] += 1
        elif status == "conflict":
            stats["conflicts"] += 1
        else:
            stats["rejected"] += 1
    
    return SyncPushResponse(
        results=results,
        total_events=len(sync_data.events),
        **stats
    )


@router.get("/pull", response_model=SyncPullResponse)
async def pull_sync(
    since_seq: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Pull ledger entries since a given sequence number.
    
    Allows devices to catch up after being offline.
    """
    result = await sync_bridge.pull_entries(db, since_seq, limit, current_user)
    return SyncPullResponse(**result)


@router.get("/status/{client_event_id}", response_model=SyncStatusResponse)
async def get_sync_status(
    client_event_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return the persisted outcome for one client-generated event ID."""
    try:
        status_result = await sync_bridge.get_sync_status(db, str(client_event_id), current_user)
    except sync_bridge.SyncRejectedError as exc:
        message = str(exc)
        status_code = 404 if "not found" in message.lower() else 403
        raise HTTPException(status_code=status_code, detail=message)
    return SyncStatusResponse(**status_result)


@router.get("/conflicts", response_model=List[ConflictItemResponse])
async def get_conflicts(
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """
    List queued sync conflicts for admin resolution (requirement 4.4.3/4.4.4).
    Includes both still-open conflicts and already-resolved ones, each with
    the competing ledger entry it collided with, when it can be found.
    """
    items = await sync_bridge.list_conflicts(db)
    return [ConflictItemResponse(**item) for item in items]


@router.post("/conflicts/{outbox_id}/resolve", response_model=dict)
async def resolve_conflict(
    outbox_id: str,
    resolve_data: ConflictResolveRequest,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """
    Resolve a queued conflict (admin only). The resolution itself is written
    as a new signed ledger event referencing both original events; neither
    original event is edited or deleted.
    """
    try:
        result = await sync_bridge.resolve_conflict(
            db=db,
            outbox_id=outbox_id,
            decision=resolve_data.decision,
            resolution_notes=resolve_data.resolution_notes,
            current_user=current_user,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return result
