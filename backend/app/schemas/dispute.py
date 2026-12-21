"""
Dispute schemas.
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class DisputeCreate(BaseModel):
    """Schema for creating a dispute."""
    related_entry_id: str
    description: str = Field(..., min_length=10)


class DisputeUpdate(BaseModel):
    """Schema for updating a dispute."""
    status: str = Field(..., pattern="^(open|reviewing|resolved)$")
    resolution_notes: Optional[str] = None


class DisputeResponse(BaseModel):
    """Schema for dispute response."""
    id: str
    worker_id: str
    related_entry_id: str
    description: str
    status: str
    resolved_by: Optional[str]
    resolution_notes: Optional[str]
    raised_at: datetime
    resolved_at: Optional[datetime]
    
    model_config = {"from_attributes": True}
