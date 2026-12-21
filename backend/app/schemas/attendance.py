"""
Attendance and work-log schemas.
"""
from datetime import datetime, date
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field


class AttendanceEventCreate(BaseModel):
    """Schema for creating an attendance event."""
    worker_id: str
    site_id: str
    event_type: str = Field(..., pattern="^(check_in|check_out|absent|half_day|leave|ack)$")
    device_timestamp: datetime
    client_event_id: str
    device_id: Optional[str] = None


class AttendanceEventResponse(BaseModel):
    """Schema for attendance event response."""
    id: str
    worker_id: str
    site_id: str
    recorded_by: str
    device_id: Optional[str]
    client_event_id: str
    event_type: str
    device_timestamp: datetime
    server_received_at: datetime
    
    model_config = {"from_attributes": True}


class PieceRateEntryCreate(BaseModel):
    """Schema for creating a piece-rate entry."""
    worker_id: str
    task_type: str = Field(..., min_length=1, max_length=100)
    quantity: Decimal = Field(..., gt=0, decimal_places=2)
    rate_snapshot: Decimal = Field(..., gt=0, decimal_places=2)
    work_date: date
    client_event_id: str


class PieceRateEntryResponse(BaseModel):
    """Schema for piece-rate entry response."""
    id: str
    worker_id: str
    recorded_by: str
    task_type: str
    quantity: Decimal
    rate_snapshot: Decimal
    work_date: date
    verified_by: Optional[str]
    created_at: datetime
    
    model_config = {"from_attributes": True}


class OvertimeEntryCreate(BaseModel):
    """Schema for creating an overtime entry."""
    worker_id: str
    hours: Decimal = Field(..., gt=0, le=24, decimal_places=2)
    work_date: date
    client_event_id: str


class OvertimeEntryResponse(BaseModel):
    """Schema for overtime entry response."""
    id: str
    worker_id: str
    hours: Decimal
    work_date: date
    approved_by: Optional[str]
    created_at: datetime
    
    model_config = {"from_attributes": True}
