"""
Wage-related schemas.
"""
from datetime import datetime, date
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field


class WagePolicyCreate(BaseModel):
    """Schema for creating a wage policy."""
    site_id: str
    wage_type: str = Field(..., pattern="^(daily|hourly|piece_rate)$")
    base_rate: Decimal = Field(..., gt=0, decimal_places=2)
    overtime_multiplier: Decimal = Field(Decimal("1.5"), ge=1, decimal_places=2)
    task_type: Optional[str] = Field(None, max_length=100)
    effective_from: date


class WagePolicyResponse(BaseModel):
    """Schema for wage policy response."""
    id: str
    site_id: str
    wage_type: str
    base_rate: Decimal
    overtime_multiplier: Decimal
    task_type: Optional[str]
    effective_from: date
    effective_to: Optional[date]
    created_by: str
    created_at: datetime
    
    model_config = {"from_attributes": True}


class AdvanceCreate(BaseModel):
    """Schema for creating an advance."""
    worker_id: str
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    reason: str = Field(..., min_length=1, max_length=255)
    given_on: date
    client_event_id: str


class AdvanceResponse(BaseModel):
    """Schema for advance response."""
    id: str
    worker_id: str
    approved_by: str
    amount: Decimal
    reason: str
    given_on: date
    created_at: datetime
    
    model_config = {"from_attributes": True}


class DeductionCreate(BaseModel):
    """Schema for creating a deduction."""
    worker_id: str
    linked_advance_id: Optional[str] = None
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    reason: str = Field(..., min_length=1, max_length=255)
    applied_on: date
    client_event_id: str


class DeductionResponse(BaseModel):
    """Schema for deduction response."""
    id: str
    worker_id: str
    linked_advance_id: Optional[str]
    amount: Decimal
    reason: str
    applied_on: date
    created_at: datetime
    
    model_config = {"from_attributes": True}


class PaymentCreate(BaseModel):
    """Schema for creating a payment."""
    worker_id: str
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    period_start: date
    period_end: date
    method: str = Field(..., pattern="^(cash|bank_transfer|upi|cheque)$")
    client_event_id: str


class PaymentResponse(BaseModel):
    """Schema for payment response."""
    id: str
    worker_id: str
    amount: Decimal
    period_start: date
    period_end: date
    method: str
    status: str
    paid_at: datetime
    
    model_config = {"from_attributes": True}


class WageStatementResponse(BaseModel):
    """Schema for wage statement response."""
    id: str
    worker_id: str
    period_start: date
    period_end: date
    gross: Decimal
    overtime_pay: Decimal
    piece_rate_pay: Decimal
    advances_recovered: Decimal
    deductions_total: Decimal
    net: Decimal
    generated_at: datetime
    policy_snapshot_ref: Optional[str]
    
    model_config = {"from_attributes": True}
