"""
Ledger API endpoints - audit trail and verification.
"""
from typing import List
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import require_roles
from app.models.user import User
from app.models.ledger import LedgerEntry
from app.schemas.ledger import LedgerEntryResponse, LedgerVerifyResponse
from app.services import trust_ledger

router = APIRouter(prefix="/ledger", tags=["ledger"])


@router.get("/entries", response_model=List[LedgerEntryResponse])
async def get_ledger_entries(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    entity_type: str | None = None,
    entity_id: str | None = None,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Get ledger entries with optional filters."""
    stmt = select(LedgerEntry).order_by(LedgerEntry.seq.desc())
    
    if entity_type:
        stmt = stmt.where(LedgerEntry.entity_type == entity_type)
    if entity_id:
        stmt = stmt.where(LedgerEntry.entity_id == entity_id)
    
    stmt = stmt.offset(skip).limit(limit)
    
    result = await db.execute(stmt)
    entries = list(result.scalars().all())
    
    return [LedgerEntryResponse.model_validate(e) for e in entries]


@router.get("/verify", response_model=LedgerVerifyResponse)
async def verify_ledger(
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Verify ledger integrity (tamper detection)."""
    result = await trust_ledger.verify_ledger(db)
    return LedgerVerifyResponse(**result)
