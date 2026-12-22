"""
Wage-related models: policies, advances, deductions, payments, statements.
"""
import uuid
from datetime import datetime, date
from decimal import Decimal
from sqlalchemy import String, Numeric, ForeignKey, DateTime, Date, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class WagePolicy(Base):
    """Wage policy model with versioning."""
    
    __tablename__ = "wage_policies"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    site_id: Mapped[str] = mapped_column(String(36), ForeignKey("sites.id"), nullable=False)
    wage_type: Mapped[str] = mapped_column(String(20), nullable=False)  # daily | hourly | piece_rate
    base_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    overtime_multiplier: Mapped[Decimal] = mapped_column(Numeric(4, 2), default=Decimal("1.5"), nullable=False)
    task_type: Mapped[str] = mapped_column(String(100), nullable=True)  # For piece_rate
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date] = mapped_column(Date, nullable=True)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    def __repr__(self) -> str:
        return f"<WagePolicy(id={self.id}, wage_type={self.wage_type}, rate={self.base_rate})>"


class Advance(Base):
    """Advance payment model."""
    
    __tablename__ = "advances"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    approved_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    reason: Mapped[str] = mapped_column(String(255), nullable=False)
    given_on: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    # Relationships
    deductions: Mapped[list["Deduction"]] = relationship("Deduction", back_populates="linked_advance")
    
    def __repr__(self) -> str:
        return f"<Advance(id={self.id}, worker_id={self.worker_id}, amount={self.amount})>"


class Deduction(Base):
    """Deduction model."""
    
    __tablename__ = "deductions"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    linked_advance_id: Mapped[str] = mapped_column(String(36), ForeignKey("advances.id"), nullable=True)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    reason: Mapped[str] = mapped_column(String(255), nullable=False)
    applied_on: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    # Relationships
    linked_advance: Mapped["Advance"] = relationship("Advance", back_populates="deductions")
    
    def __repr__(self) -> str:
        return f"<Deduction(id={self.id}, worker_id={self.worker_id}, amount={self.amount})>"


class Payment(Base):
    """Payment record model."""
    
    __tablename__ = "payments"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)
    method: Mapped[str] = mapped_column(String(20), nullable=False)  # cash | bank_transfer | upi | cheque
    status: Mapped[str] = mapped_column(String(20), default="recorded", nullable=False)
    paid_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    def __repr__(self) -> str:
        return f"<Payment(id={self.id}, worker_id={self.worker_id}, amount={self.amount})>"


class WageStatement(Base):
    """Computed wage statement model (one cached row per worker and period)."""
    
    __tablename__ = "wage_statements"
    __table_args__ = (
        UniqueConstraint("worker_id", "period_start", "period_end", name="uq_wage_statements_worker_period"),
    )
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    period_start: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    period_end: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    days_present: Mapped[int] = mapped_column(default=0, nullable=False)
    days_absent: Mapped[int] = mapped_column(default=0, nullable=False)
    gross: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"), nullable=False)
    overtime_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"), nullable=False)
    piece_rate_pay: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"), nullable=False)
    advances_recovered: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"), nullable=False)
    deductions_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"), nullable=False)
    net: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"), nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    policy_snapshot_ref: Mapped[str] = mapped_column(Text, nullable=True)
    
    def __repr__(self) -> str:
        return f"<WageStatement(id={self.id}, worker_id={self.worker_id}, net={self.net})>"
