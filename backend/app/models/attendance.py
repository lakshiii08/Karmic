"""
Attendance and work-log models: attendance events, piece-rate entries, overtime.
"""
import uuid
from datetime import datetime, date
from decimal import Decimal
from sqlalchemy import String, Numeric, ForeignKey, DateTime, Date
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class AttendanceEvent(Base):
    """Attendance event model."""
    
    __tablename__ = "attendance_events"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    site_id: Mapped[str] = mapped_column(String(36), ForeignKey("sites.id"), nullable=False)
    recorded_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    device_id: Mapped[str] = mapped_column(String(36), ForeignKey("devices.id"), nullable=True)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(20), nullable=False)  # check_in | check_out | absent | half_day | leave | ack
    device_timestamp: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    server_received_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    def __repr__(self) -> str:
        return f"<AttendanceEvent(id={self.id}, worker_id={self.worker_id}, type={self.event_type})>"


class PieceRateEntry(Base):
    """Piece-rate work entry model."""
    
    __tablename__ = "piece_rate_entries"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    recorded_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    task_type: Mapped[str] = mapped_column(String(100), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    rate_snapshot: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    verified_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    def __repr__(self) -> str:
        return f"<PieceRateEntry(id={self.id}, worker_id={self.worker_id}, quantity={self.quantity})>"


class OvertimeEntry(Base):
    """Overtime work entry model."""
    
    __tablename__ = "overtime_entries"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    hours: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    approved_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    def __repr__(self) -> str:
        return f"<OvertimeEntry(id={self.id}, worker_id={self.worker_id}, hours={self.hours})>"
