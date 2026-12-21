"""
Sync API endpoints - offline synchronization.
"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.sync import SyncPushRequest, SyncPushResponse, SyncPullResponse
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
            device_id=sync_data.device_id,
            client_event_id=event.client_event_id,
            entity_type=event.entity_type,
            payload=event.payload,
            signed_by=current_user.id,
            client_signature=event.client_signature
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
    result = await sync_bridge.pull_entries(db, since_seq, limit)
    return SyncPullResponse(**result)
