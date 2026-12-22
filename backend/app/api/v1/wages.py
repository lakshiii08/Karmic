"""
Wages API endpoints - advances, deductions, payments, statements.
"""
from datetime import date
from decimal import Decimal
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.user import User
from app.models.wage import Advance, Deduction, Payment
from app.schemas.wage import (
    AdvanceCreate, AdvanceResponse,
    DeductionCreate, DeductionResponse,
    PaymentCreate, PaymentResponse,
    WageStatementResponse
)
from app.services import trust_ledger, wage_engine, wage_statement
from app.crud import user as crud_user
from sqlalchemy.exc import IntegrityError

router = APIRouter(prefix="/wages", tags=["wages"])


async def _load_worker_for_money_write(db: AsyncSession, current_user: User, worker_id: str) -> User:
    """Return the worker an advance/deduction/payment is for, enforcing site scope.

    Without this a bad worker_id surfaced as a foreign-key IntegrityError that
    the handlers below would misreport as a duplicate client_event_id.
    """
    worker = await db.get(User, worker_id)
    if not worker or worker.role != "worker":
        raise HTTPException(status_code=404, detail="Worker not found")
    if current_user.role == "supervisor" and current_user.site_id != worker.site_id:
        raise HTTPException(status_code=403, detail="Supervisors may only record wage entries for workers at their own site")
    return worker


async def _outstanding_balance(db: AsyncSession, advance: Advance) -> Decimal:
    """Advance amount minus everything already recovered through linked deductions."""
    recovered = await db.scalar(
        select(func.coalesce(func.sum(Deduction.amount), 0)).where(Deduction.linked_advance_id == advance.id)
    )
    return wage_engine.compute_outstanding_advance(advance.amount, Decimal(str(recovered or 0)))


@router.post("/advances", response_model=AdvanceResponse)
async def create_advance(
    advance_data: AdvanceCreate,
    current_user: User = Depends(require_roles(["supervisor", "admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Give an advance to a worker."""
    await _load_worker_for_money_write(db, current_user, advance_data.worker_id)
    advance = Advance(
        worker_id=advance_data.worker_id,
        approved_by=current_user.id,
        client_event_id=advance_data.client_event_id,
        amount=advance_data.amount,
        reason=advance_data.reason,
        given_on=advance_data.given_on
    )

    db.add(advance)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="An advance with this client_event_id was already recorded")
    await db.refresh(advance)

    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="advance",
        entity_id=advance.id,
        event_type="ADVANCE_GIVEN",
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
    """Apply a deduction. A deduction linked to an advance recovers that advance."""
    await _load_worker_for_money_write(db, current_user, deduction_data.worker_id)

    if deduction_data.linked_advance_id:
        # Lock the advance row so two simultaneous recoveries cannot together
        # exceed what the worker actually still owes.
        advance_result = await db.execute(
            select(Advance).where(Advance.id == deduction_data.linked_advance_id).with_for_update()
        )
        advance = advance_result.scalars().first()
        if advance is None:
            raise HTTPException(status_code=404, detail="Linked advance not found")
        if advance.worker_id != deduction_data.worker_id:
            raise HTTPException(status_code=422, detail="The linked advance belongs to a different worker")
        outstanding = await _outstanding_balance(db, advance)
        if deduction_data.amount > outstanding:
            raise HTTPException(
                status_code=422,
                detail=f"Deduction of {deduction_data.amount} exceeds the advance's outstanding balance of {outstanding}",
            )

    deduction = Deduction(
        worker_id=deduction_data.worker_id,
        linked_advance_id=deduction_data.linked_advance_id,
        client_event_id=deduction_data.client_event_id,
        amount=deduction_data.amount,
        reason=deduction_data.reason,
        applied_on=deduction_data.applied_on
    )

    db.add(deduction)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="A deduction with this client_event_id was already recorded")
    await db.refresh(deduction)

    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="deduction",
        entity_id=deduction.id,
        event_type="DEDUCTION_APPLIED",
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
    await _load_worker_for_money_write(db, current_user, payment_data.worker_id)
    if payment_data.period_end < payment_data.period_start:
        raise HTTPException(status_code=422, detail="period_end must be on or after period_start")

    payment = Payment(
        worker_id=payment_data.worker_id,
        client_event_id=payment_data.client_event_id,
        amount=payment_data.amount,
        period_start=payment_data.period_start,
        period_end=payment_data.period_end,
        method=payment_data.method
    )

    db.add(payment)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="A payment with this client_event_id was already recorded")
    await db.refresh(payment)

    # Append to ledger
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="payment",
        entity_id=payment.id,
        event_type="PAYMENT_RECORDED",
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


def _resolve_worker_scope(current_user: User, requested_worker_id: str | None) -> str | None:
    """
    Workers may only ever see their own records; supervisors/admins may see
    any worker (optionally narrowed by worker_id). Raises 403 if a worker
    asks for someone else's.
    """
    if current_user.role == "worker":
        if requested_worker_id and requested_worker_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied")
        return current_user.id
    return requested_worker_id


@router.get("/advances", response_model=List[AdvanceResponse])
async def list_advances(
    worker_id: str | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """List advances, newest first. Workers only ever see their own."""
    effective_worker_id = _resolve_worker_scope(current_user, worker_id)
    stmt = select(Advance).order_by(Advance.given_on.desc(), Advance.created_at.desc())
    if current_user.role == "supervisor":
        stmt = stmt.join(User, User.id == Advance.worker_id).where(User.site_id == current_user.site_id)
    if effective_worker_id:
        stmt = stmt.where(Advance.worker_id == effective_worker_id)
    stmt = stmt.offset(skip).limit(limit)
    result = await db.execute(stmt)
    return [AdvanceResponse.model_validate(a) for a in result.scalars().all()]


@router.get("/deductions", response_model=List[DeductionResponse])
async def list_deductions(
    worker_id: str | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """List deductions, newest first. Workers only ever see their own."""
    effective_worker_id = _resolve_worker_scope(current_user, worker_id)
    stmt = select(Deduction).order_by(Deduction.applied_on.desc(), Deduction.created_at.desc())
    if current_user.role == "supervisor":
        stmt = stmt.join(User, User.id == Deduction.worker_id).where(User.site_id == current_user.site_id)
    if effective_worker_id:
        stmt = stmt.where(Deduction.worker_id == effective_worker_id)
    stmt = stmt.offset(skip).limit(limit)
    result = await db.execute(stmt)
    return [DeductionResponse.model_validate(d) for d in result.scalars().all()]


@router.get("/payments", response_model=List[PaymentResponse])
async def list_payments(
    worker_id: str | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """List payments, newest first. Workers only ever see their own."""
    effective_worker_id = _resolve_worker_scope(current_user, worker_id)
    stmt = select(Payment).order_by(Payment.paid_at.desc())
    if current_user.role == "supervisor":
        stmt = stmt.join(User, User.id == Payment.worker_id).where(User.site_id == current_user.site_id)
    if effective_worker_id:
        stmt = stmt.where(Payment.worker_id == effective_worker_id)
    stmt = stmt.offset(skip).limit(limit)
    result = await db.execute(stmt)
    return [PaymentResponse.model_validate(p) for p in result.scalars().all()]


@router.get("/{worker_id}/statement", response_model=WageStatementResponse)
async def get_wage_statement(
    worker_id: str,
    period_start: date = Query(...),
    period_end: date = Query(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Generate the wage statement for a period (inclusive of both end dates)."""
    # Authorization
    if current_user.role == "worker" and current_user.id != worker_id:
        raise HTTPException(status_code=403, detail="Access denied")

    worker = await crud_user.get_by_id(db, worker_id)
    if not worker:
        raise HTTPException(status_code=404, detail="Worker not found")
    if current_user.role == "supervisor" and current_user.site_id != worker.site_id:
        raise HTTPException(status_code=403, detail="Supervisors may only access wage statements for their own site")

    try:
        statement = await wage_statement.generate_statement(
            db, worker, period_start, period_end, signed_by=current_user.id
        )
    except wage_statement.InvalidPeriodError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    return WageStatementResponse.model_validate(statement)
