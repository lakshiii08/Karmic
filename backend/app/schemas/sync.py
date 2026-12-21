"""
Sync schemas for offline synchronization.
"""
from typing import List, Optional, Any
from pydantic import BaseModel


class SyncEventPayload(BaseModel):
    """Schema for a single sync event."""
    client_event_id: str
    entity_type: str
    payload: dict[str, Any]
    client_signature: Optional[str] = None


class SyncPushRequest(BaseModel):
    """Schema for push sync request."""
    device_id: str
    events: List[SyncEventPayload]


class SyncEventResult(BaseModel):
    """Schema for sync event result."""
    client_event_id: str
    status: str  # applied | duplicate | conflict | rejected
    server_entry_id: Optional[str] = None
    message: Optional[str] = None


class SyncPushResponse(BaseModel):
    """Schema for push sync response."""
    results: List[SyncEventResult]
    total_events: int
    applied: int
    duplicates: int
    conflicts: int
    rejected: int


class SyncPullResponse(BaseModel):
    """Schema for pull sync response."""
    entries: List[dict[str, Any]]
    last_seq: int
    has_more: bool
