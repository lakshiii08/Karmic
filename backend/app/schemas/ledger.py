"""TrustLedger response schemas."""
from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel


class LedgerEntryResponse(BaseModel):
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
    # Existing field retained for backwards compatibility.
    is_valid: bool
    # Explicit result names requested by the TrustLedger contract.
    verified: bool
    total_entries: int
    total_events: int
    invalid_events: int
    message: str
    first_mismatch_seq: Optional[int] = None
    first_invalid_event: Optional[str] = None
    error_message: Optional[str] = None
    head_hash: Optional[str] = None
    # Honest limitation: without an independently retained signed checkpoint,
    # a fully valid prefix cannot reveal whether a later tail was deleted.
    checkpoint_warning: Optional[str] = None
