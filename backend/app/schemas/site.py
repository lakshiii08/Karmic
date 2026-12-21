"""
Site schemas.
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class SiteCreate(BaseModel):
    """Schema for creating a site."""
    name: str = Field(..., min_length=1, max_length=255)
    location: str = Field(..., min_length=1, max_length=255)
    supervisor_id: Optional[str] = None


class SiteResponse(BaseModel):
    """Schema for site response."""
    id: str
    name: str
    location: str
    supervisor_id: Optional[str]
    created_at: datetime
    
    model_config = {"from_attributes": True}
