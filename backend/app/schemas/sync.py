"""Request/response contracts for retry-safe offline synchronization."""
from datetime import datetime
from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


SyncEntityType = Literal["attendance", "piece_rate", "overtime"]
SyncResultStatus = Literal["applied", "duplicate", "conflict", "rejected"]


class SyncEventPayload(BaseModel):
    """One client-created event waiting in an offline outbox."""

    client_event_id: UUID
    entity_type: SyncEntityType
    payload: dict[str, Any] = Field(default_factory=dict)
    # Original occurrence time is supplied separately from server receipt time;
    # the backend still validates and normalizes entity-specific timestamps.
    original_event_at: Optional[datetime] = None
    client_submitted_at: Optional[datetime] = None
    client_signature: Optional[str] = Field(default=None, max_length=1024)


class SyncPushRequest(BaseModel):
    """Authenticated batch from exactly one registered device."""

    device_id: UUID
    events: list[SyncEventPayload] = Field(..., min_length=1, max_length=100)

    @field_validator("events")
    @classmethod
    def require_unique_event_ids(cls, events: list[SyncEventPayload]) -> list[SyncEventPayload]:
        ids = [event.client_event_id for event in events]
        if len(ids) != len(set(ids)):
            raise ValueError("A sync batch cannot contain the same client_event_id twice")
        return events


class SyncEventResult(BaseModel):
    """Per-event result. A 200 batch response can safely contain mixed outcomes."""

    client_event_id: str
    status: SyncResultStatus
    server_entry_id: Optional[str] = None
    conflict_id: Optional[str] = None
    original_event_at: Optional[datetime] = None
    client_submitted_at: Optional[datetime] = None
    server_received_at: Optional[datetime] = None
    message: Optional[str] = None


class SyncPushResponse(BaseModel):
    results: list[SyncEventResult]
    total_events: int
    applied: int
    duplicates: int
    conflicts: int
    rejected: int


class SyncPullResponse(BaseModel):
    entries: list[dict[str, Any]]
    last_seq: int
    has_more: bool


class ConflictItemResponse(BaseModel):
    """A pending/resolved sync conflict visible to administrators."""

    id: str
    device_id: str
    client_event_id: str
    entity_type: str
    payload: dict[str, Any]
    status: str
    created_at: datetime
    resolved_by: Optional[str] = None
    resolution: Optional[str] = None
    resolution_notes: Optional[str] = None
    resolved_at: Optional[datetime] = None
    conflicting_entry: Optional[dict[str, Any]] = None


class ConflictResolveRequest(BaseModel):
    decision: Literal["keep_existing", "apply_new"]
    resolution_notes: str = Field(..., min_length=1, max_length=500)


class SyncStatusResponse(BaseModel):
    """Persisted status for one client-generated event identifier."""

    client_event_id: str
    entity_type: str
    status: Literal["applied", "conflict", "resolved"]
    server_entry_id: Optional[str] = None
    conflict_id: Optional[str] = None
    server_received_at: datetime
    resolved_at: Optional[datetime] = None
