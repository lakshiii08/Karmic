"""AI Assist API endpoints."""
from decimal import Decimal
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.worklog_extraction import extract_worklog
from app.core.database import get_db
from app.core.security import get_current_user
from app.core.timeutils import business_today
from app.models.user import User
from app.models.wage import Advance, Deduction
from app.schemas.assist import WorkLogExtractionRequest, WorkLogExtractionResponse
from app.services import ai_assist, wage_statement

router = APIRouter(prefix="/assist", tags=["assist"])


class AssistRequest(BaseModel):
    """Question for a wage/work explanation grounded in server-side facts."""

    question: str = Field(..., min_length=1, max_length=2000)
    language: Literal["en", "hi"] = "en"
    # Optional for workers (defaults to their own profile); required in the UI
    # when a supervisor/admin wants a specific worker explanation.
    worker_id: Optional[str] = None
    # Retained for request compatibility but deliberately not trusted for pay
    # figures. The server constructs the authoritative context below.
    context: dict[str, Any] = Field(default_factory=dict)


class AssistResponse(BaseModel):
    answer: str
    is_fallback: bool
    fallback_reason: Optional[str] = None
    context: dict[str, Any]


async def _resolve_worker_for_assist(db: AsyncSession, current_user: User, requested_worker_id: Optional[str]) -> User:
    worker_id = requested_worker_id or current_user.id
    worker = await db.get(User, worker_id)
    if not worker or worker.role != "worker":
        raise HTTPException(status_code=404, detail="Worker not found")

    if current_user.role == "worker" and worker.id != current_user.id:
        raise HTTPException(status_code=403, detail="Workers may only request explanations for their own records")
    if current_user.role == "supervisor" and current_user.site_id != worker.site_id:
        raise HTTPException(status_code=403, detail="Supervisors may only request explanations for workers at their own site")
    return worker


async def _authoritative_context(db: AsyncSession, worker: User) -> dict[str, Any]:
    """Load deterministic figures; do not accept client-provided financial facts.

    The figures are computed now for the current business month (month start
    through today), the same default period the Earnings page shows, so the
    assistant never explains a stale or missing cached statement.
    """
    today = business_today()
    figures = await wage_statement.compute_figures(db, worker, today.replace(day=1), today)

    advances_result = await db.execute(select(Advance).where(Advance.worker_id == worker.id))
    advances = list(advances_result.scalars().all())
    deductions_result = await db.execute(
        select(Deduction).where(
            Deduction.worker_id == worker.id,
            Deduction.linked_advance_id.isnot(None),
        )
    )
    recovered_by_advance: dict[str, Decimal] = {}
    for deduction in deductions_result.scalars().all():
        if deduction.linked_advance_id:
            recovered_by_advance[deduction.linked_advance_id] = (
                recovered_by_advance.get(deduction.linked_advance_id, Decimal("0")) + deduction.amount
            )
    outstanding_advance = sum(
        (max(Decimal("0"), advance.amount - recovered_by_advance.get(advance.id, Decimal("0"))) for advance in advances),
        Decimal("0"),
    )

    return {
        "worker_id": worker.id,
        "worker_name": worker.name,
        "outstanding_advance": str(outstanding_advance),
        "statement_available": True,
        "period_start": figures.period_start.isoformat(),
        "period_end": figures.period_end.isoformat(),
        "days_present": figures.days_present,
        "days_absent": figures.days_absent,
        "gross": str(figures.gross),
        "overtime_pay": str(figures.overtime_pay),
        "piece_rate_pay": str(figures.piece_rate_pay),
        "advances_recovered": str(figures.advances_recovered),
        "deductions_total": str(figures.deductions_total),
        "net": str(figures.net),
        "overtime_hours": str(figures.overtime_hours),
    }


@router.post("/chat", response_model=AssistResponse)
async def ask_assistant(
    request: AssistRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Explain server-authorized deterministic figures; AI never computes pay."""
    worker = await _resolve_worker_for_assist(db, current_user, request.worker_id)
    context = await _authoritative_context(db, worker)
    result = await ai_assist.ask_assistant(
        question=request.question,
        context=context,
        language=request.language,
    )
    return AssistResponse(**result)


@router.post("/worklog-extraction", response_model=WorkLogExtractionResponse)
async def extract_worklog_draft(
    request: WorkLogExtractionRequest,
    current_user: User = Depends(get_current_user),
):
    """Create a reviewed draft; never write, price, or approve a work log."""
    return await extract_worklog(request.text, request.language)
