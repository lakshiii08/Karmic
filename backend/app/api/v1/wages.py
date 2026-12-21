"""
Wages API endpoints - advances, deductions, payments, statements.
"""
from datetime import date
from decimal import Decimal
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.user import User
from app.models.wage import Advance, Deduction, Payment, WageStatement
from app.schemas.wage import (
    AdvanceCreate, AdvanceResponse,
    DeductionCreate, DeductionResponse,
    PaymentCreate, PaymentResponse,
    WageStatementResponse
)
from app.services import trust_ledger, wage_engine

router = APIRouter(prefix="/wages", tags=["wages"])


@router.post("/advances", response_model=AdvanceResponse)
async def create_advance(
    advance_data: AdvanceCreate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Give an advance to a worker."""
    advance = Advance(
        worker_id=advance_data.worker_id,
        approved_by=current_user.id,
        client_event_id=advance_data.client_event_id,
        amount=advance_data.amount,
        reason=advance_data.reason,
        given_on=advance_data.given_on
    )
    
    db.add(advance)
    await db.flush()
    await db.refresh(advance)
    
    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="advance",
        entity_id=advance.id,
        event_type="given",
        payload={
            "worker_id": advance.worker_id,
            "amount": str(advance.amount),
            "reason": advance.reason,
            "given_on": advance.given_on.isoformat()
        },
        signed_by=current_user.id,
        client_event_id=advance_data.client_event_id
    )
    
    return AdvanceResponse.model_validate(advance)


@router.post("/deductions", response_model=DeductionResponse)
async def create_deduction(
    deduction_data: DeductionCreate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Apply a deduction."""
    deduction = Deduction(
        worker_id=deduction_data.worker_id,
        linked_advance_id=deduction_data.linked_advance_id,
        client_event_id=deduction_data.client_event_id,
        amount=deduction_data.amount,
        reason=deduction_data.reason,
        applied_on=deduction_data.applied_on
    )
    
    db.add(deduction)
    await db.flush()
    await db.refresh(deduction)
    
    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="deduction",
        entity_id=deduction.id,
        event_type="applied",
        payload={
            "worker_id": deduction.worker_id,
            "linked_advance_id": deduction.linked_advance_id,
            "amount": str(deduction.amount),
            "reason": deduction.reason,
            "applied_on": deduction.applied_on.isoformat()
        },
        signed_by=current_user.id,
        client_event_id=deduction_data.client_event_id
    )
    
    return DeductionResponse.model_validate(deduction)


@router.post("/payments", response_model=PaymentResponse)
async def record_payment(
    payment_data: PaymentCreate,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Record a payment (admin only)."""
    payment = Payment(
        worker_id=payment_data.worker_id,
        client_event_id=payment_data.client_event_id,
        amount=payment_data.amount,
        period_start=payment_data.period_start,
        period_end=payment_data.period_end,
        method=payment_data.method
    )
    
    db.add(payment)
    await db.flush()
    await db.refresh(payment)
    
    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="payment",
        entity_id=payment.id,
        event_type="recorded",
        payload={
            "worker_id": payment.worker_id,
            "amount": str(payment.amount),
            "period_start": payment.period_start.isoformat(),
            "period_end": payment.period_end.isoformat(),
            "method": payment.method
        },
        signed_by=current_user.id,
        client_event_id=payment_data.client_event_id
    )
    
    return PaymentResponse.model_validate(payment)


@router.get("/{worker_id}/statement", response_model=WageStatementResponse)
async def get_wage_statement(
    worker_id: str,
    period_start: date = Query(...),
    period_end: date = Query(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Generate wage statement for a period."""
    # Authorization
    if current_user.role == "worker" and current_user.id != worker_id:
        raise HTTPException(status_code=403, detail="Access denied")
    
    # Calculate wage components
    piece_entries = await wage_engine.get_piece_rate_entries(db, worker_id, period_start, period_end)
    overtime_hours = await wage_engine.get_overtime_hours(db, worker_id, period_start, period_end)
    advances = await wage_engine.get_advances_in_period(db, worker_id, period_start, period_end)
    deductions = await wage_engine.get_deductions_in_period(db, worker_id, period_start, period_end)
    
    # Calculate totals
    piece_rate_pay = wage_engine.compute_piece_rate_pay([
        {"quantity": e.quantity, "rate_snapshot": e.rate_snapshot}
        for e in piece_entries
    ])
    
    overtime_pay = wage_engine.compute_overtime_pay(
        overtime_hours,
        Decimal("50"),  # Assuming hourly rate - should come from policy
        Decimal("1.5")
    )
    
    gross = Decimal("0")  # Daily wage would be calculated from attendance
    advances_recovered = sum((d.amount for d in deductions if d.linked_advance_id), Decimal("0"))
    deductions_total = sum((d.amount for d in deductions if not d.linked_advance_id), Decimal("0"))
    
    net = wage_engine.compute_net(gross, overtime_pay, piece_rate_pay, advances_recovered, deductions_total)
    
    # Create or update statement
    stmt = select(WageStatement).where(
        WageStatement.worker_id == worker_id,
        WageStatement.period_start == period_start,
        WageStatement.period_end == period_end
    )
    result = await db.execute(stmt)
    statement = result.scalar_one_or_none()
    
    if not statement:
        statement = WageStatement(
            worker_id=worker_id,
            period_start=period_start,
            period_end=period_end
        )
        db.add(statement)
    
    statement.gross = gross
    statement.overtime_pay = overtime_pay
    statement.piece_rate_pay = piece_rate_pay
    statement.advances_recovered = advances_recovered
    statement.deductions_total = deductions_total
    statement.net = net
    
    await db.flush()
    await db.refresh(statement)
    
    return WageStatementResponse.model_validate(statement)
