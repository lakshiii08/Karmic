"""
Disputes API endpoints.
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.user import User
from app.models.dispute import Dispute
from app.schemas.dispute import DisputeCreate, DisputeUpdate, DisputeResponse
from datetime import datetime
from app.services import trust_ledger

router = APIRouter(prefix="/disputes", tags=["disputes"])


@router.post("", response_model=DisputeResponse)
async def create_dispute(
    dispute_data: DisputeCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Create a new dispute (workers can dispute their own entries)."""
    dispute = Dispute(
        worker_id=current_user.id,
        related_entry_id=dispute_data.related_entry_id,
        description=dispute_data.description
    )
    
    db.add(dispute)
    await db.flush()
    await db.refresh(dispute)
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="dispute",
        entity_id=dispute.id,
        event_type="DISPUTE_RAISED",
        payload={
            "dispute_id": dispute.id,
            "worker_id": dispute.worker_id,
            "related_entry_id": dispute.related_entry_id,
            "description": dispute.description,
            "status": dispute.status,
        },
        signed_by=current_user.id,
    )
    
    return DisputeResponse.model_validate(dispute)


@router.get("", response_model=List[DisputeResponse])
async def list_disputes(
    status: str | None = Query(None, pattern="^(open|reviewing|resolved)$"),
    worker_id: str | None = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """List disputes."""
    stmt = select(Dispute)
    
    # Workers can only see their own disputes
    if current_user.role == "worker":
        stmt = stmt.where(Dispute.worker_id == current_user.id)
    elif worker_id:
        stmt = stmt.where(Dispute.worker_id == worker_id)
    
    if status:
        stmt = stmt.where(Dispute.status == status)
    
    stmt = stmt.order_by(Dispute.raised_at.desc())
    
    result = await db.execute(stmt)
    disputes = list(result.scalars().all())
    
    return [DisputeResponse.model_validate(d) for d in disputes]


@router.patch("/{dispute_id}", response_model=DisputeResponse)
async def update_dispute(
    dispute_id: str,
    dispute_update: DisputeUpdate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Update dispute status (supervisor/admin only)."""
    stmt = select(Dispute).where(Dispute.id == dispute_id)
    result = await db.execute(stmt)
    dispute = result.scalar_one_or_none()
    
    if not dispute:
        raise HTTPException(status_code=404, detail="Dispute not found")
    
    dispute.status = dispute_update.status
    if dispute_update.resolution_notes:
        dispute.resolution_notes = dispute_update.resolution_notes
    
    if dispute_update.status == "resolved":
        dispute.resolved_by = current_user.id
        dispute.resolved_at = datetime.utcnow()
    
    await db.flush()
    await db.refresh(dispute)
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="dispute_resolution",
        entity_id=dispute.id,
        event_type="DISPUTE_STATUS_UPDATED",
        payload={
            "dispute_id": dispute.id,
            "worker_id": dispute.worker_id,
            "status": dispute.status,
            "resolution_notes": dispute.resolution_notes,
            "resolved_by": dispute.resolved_by,
            "resolved_at": dispute.resolved_at.isoformat() if dispute.resolved_at else None,
        },
        signed_by=current_user.id,
    )
    
    return DisputeResponse.model_validate(dispute)
