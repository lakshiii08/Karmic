"""
Sync Bridge Service - Handles offline synchronization.

Implements:
- Push sync (device → server)
- Pull sync (server → device)
- Conflict detection
- Idempotency via client_event_id
"""
from typing import List, Dict, Any
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.sync import SyncOutbox
from app.models.ledger import LedgerEntry
from app.services import trust_ledger


async def check_duplicate(db: AsyncSession, client_event_id: str) -> bool:
    """
    Check if a client event has already been processed.
    
    Args:
        db: Database session
        client_event_id: Client-generated event ID
        
    Returns:
        True if event already exists
    """
    # Check in ledger
    stmt = select(LedgerEntry).where(LedgerEntry.client_event_id == client_event_id)
    result = await db.execute(stmt)
    if result.scalar_one_or_none():
        return True
    
    # Check in outbox
    stmt = select(SyncOutbox).where(SyncOutbox.client_event_id == client_event_id)
    result = await db.execute(stmt)
    return result.scalar_one_or_none() is not None


async def detect_conflict(
    db: AsyncSession,
    entity_type: str,
    worker_id: str,
    work_date: str,
    new_device_id: str
) -> bool:
    """
    Detect if there's a conflicting event for the same worker/date from a different device.
    
    Args:
        db: Database session
        entity_type: Entity type
        worker_id: Worker ID
        work_date: Work date
        new_device_id: Device ID of new event
        
    Returns:
        True if conflict detected
    """
    # Check if there's already an entry for this worker/date from a different device
    stmt = select(LedgerEntry).where(
        and_(
            LedgerEntry.entity_type == entity_type,
            LedgerEntry.payload['worker_id'].astext == worker_id,
            LedgerEntry.payload['work_date'].astext == work_date,
            LedgerEntry.device_id != new_device_id
        )
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none() is not None


async def push_event(
    db: AsyncSession,
    device_id: str,
    client_event_id: str,
    entity_type: str,
    payload: Dict[str, Any],
    signed_by: str,
    client_signature: str | None = None
) -> Dict[str, Any]:
    """
    Process a single push event from a device.
    
    Args:
        db: Database session
        device_id: Device ID
        client_event_id: Client event ID
        entity_type: Entity type
        payload: Event payload
        signed_by: User ID
        client_signature: Optional client signature
        
    Returns:
        Dict with status and result
    """
    # Check for duplicate
    if await check_duplicate(db, client_event_id):
        return {
            "client_event_id": client_event_id,
            "status": "duplicate",
            "message": "Event already processed"
        }
    
    # Check for conflicts (simplified - would need more complex logic in production)
    worker_id = payload.get("worker_id")
    work_date = payload.get("work_date") or payload.get("device_timestamp", "")
    
    if worker_id and work_date:
        if await detect_conflict(db, entity_type, worker_id, work_date, device_id):
            # Store both conflicting events
            outbox = SyncOutbox(
                device_id=device_id,
                client_event_id=client_event_id,
                entity_type=entity_type,
                payload=payload,
                status="conflict"
            )
            db.add(outbox)
            await db.flush()
            
            return {
                "client_event_id": client_event_id,
                "status": "conflict",
                "message": "Conflict detected - requires manual resolution"
            }
    
    # Create ledger entry
    try:
        entry = await trust_ledger.append_ledger_entry(
            db=db,
            entity_type=entity_type,
            entity_id=payload.get("id", client_event_id),
            event_type="sync_push",
            payload=payload,
            signed_by=signed_by,
            device_id=device_id,
            client_event_id=client_event_id,
            client_signature=client_signature
        )
        
        # Also record in outbox as applied
        outbox = SyncOutbox(
            device_id=device_id,
            client_event_id=client_event_id,
            entity_type=entity_type,
            payload=payload,
            status="applied",
            server_entry_id=entry.id
        )
        db.add(outbox)
        await db.flush()
        
        return {
            "client_event_id": client_event_id,
            "status": "applied",
            "server_entry_id": entry.id
        }
    
    except Exception as e:
        return {
            "client_event_id": client_event_id,
            "status": "rejected",
            "message": str(e)
        }


async def pull_entries(
    db: AsyncSession,
    since_seq: int,
    limit: int = 100
) -> Dict[str, Any]:
    """
    Pull ledger entries since a given sequence number.
    
    Args:
        db: Database session
        since_seq: Starting sequence number
        limit: Maximum entries to return
        
    Returns:
        Dict with entries and metadata
    """
    stmt = select(LedgerEntry).where(
        LedgerEntry.seq > since_seq
    ).order_by(LedgerEntry.seq).limit(limit)
    
    result = await db.execute(stmt)
    entries = list(result.scalars().all())
    
    return {
        "entries": [
            {
                "seq": e.seq,
                "id": e.id,
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "event_type": e.event_type,
                "payload": e.payload,
                "this_hash": e.this_hash,
                "signed_by": e.signed_by,
                "created_at": e.created_at.isoformat()
            }
            for e in entries
        ],
        "last_seq": entries[-1].seq if entries else since_seq,
        "has_more": len(entries) == limit
    }
