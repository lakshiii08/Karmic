"""
Ledger schemas.
"""
from datetime import datetime
from typing import Optional, Any
from pydantic import BaseModel


class LedgerEntryResponse(BaseModel):
    """Schema for ledger entry response."""
    seq: int
    id: str
    entity_type: str
    entity_id: str
    event_type: str
    payload: dict[str, Any]
    prev_hash: str
    this_hash: str
    server_signature: str
    client_signature: Optional[str]
    signed_by: str
    device_id: Optional[str]
    client_event_id: Optional[str]
    created_at: datetime
    
    model_config = {"from_attributes": True}


class LedgerVerifyResponse(BaseModel):
    """Schema for ledger verification response."""
    is_valid: bool
    total_entries: int
    first_mismatch_seq: Optional[int] = None
    error_message: Optional[str] = None
