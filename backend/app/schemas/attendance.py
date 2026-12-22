"""
Attendance and work-log schemas.
"""
from datetime import datetime, date
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field, field_validator
from app.core.timeutils import ensure_not_future, to_business_naive


class AttendanceEventCreate(BaseModel):
    """Schema for creating an attendance event."""
    worker_id: str
    site_id: str
    event_type: str = Field(..., pattern="^(check_in|check_out|absent|half_day|leave|ack)$")
    device_timestamp: datetime
    client_event_id: str
    device_id: Optional[str] = None

    @field_validator("device_timestamp")
    @classmethod
    def _normalise_device_timestamp(cls, value: datetime) -> datetime:
        """Store attendance as naive business-local time so its date is the work date.

        An aware timestamp (e.g. ``...Z`` from an older client) would otherwise be
        converted by the database session timezone, which can move it onto a
        different calendar date than the one the worker actually worked.
        """
        local = to_business_naive(value)
        ensure_not_future(local.date(), "device_timestamp")
        return local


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

    @field_validator("work_date")
    @classmethod
    def _work_date_not_future(cls, value: date) -> date:
        return ensure_not_future(value, "work_date")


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

    @field_validator("work_date")
    @classmethod
    def _work_date_not_future(cls, value: date) -> date:
        return ensure_not_future(value, "work_date")


class OvertimeEntryResponse(BaseModel):
    """Schema for overtime entry response."""
    id: str
    worker_id: str
    hours: Decimal
    work_date: date
    approved_by: Optional[str]
    created_at: datetime
    
    model_config = {"from_attributes": True}
