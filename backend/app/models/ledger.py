"""
TrustLedger model - append-only immutable event log.
"""
import uuid
from datetime import datetime
from sqlalchemy import String, BigInteger, ForeignKey, DateTime, Text, JSON, event
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class LedgerEntry(Base):
    """
    Immutable ledger entry for audit trail.
    
    Every mutating action (attendance, wage, approval, etc.) is recorded here.
    Hash-chained and digitally signed to prevent tampering.
    """
    
    __tablename__ = "ledger_entries"
    
    # seq is server-assigned monotonic integer for ordering
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    entity_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    prev_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    this_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    server_signature: Mapped[str] = mapped_column(Text, nullable=False)
    client_signature: Mapped[str] = mapped_column(Text, nullable=True)
    signed_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    device_id: Mapped[str] = mapped_column(String(36), ForeignKey("devices.id"), nullable=True)
    client_event_id: Mapped[str] = mapped_column(String(36), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    
    def __repr__(self) -> str:
        return f"<LedgerEntry(seq={self.seq}, entity_type={self.entity_type}, event_type={self.event_type})>"


@event.listens_for(LedgerEntry, "before_update")
def _prevent_ledger_update(_mapper, _connection, _target):
    """Prevent normal ORM code from rewriting an immutable ledger row.

    Database-role/trigger enforcement remains the production deployment layer;
    this guard prevents accidental mutation through the application itself.
    """
    raise ValueError("TrustLedger entries are append-only and cannot be updated")


@event.listens_for(LedgerEntry, "before_delete")
def _prevent_ledger_delete(_mapper, _connection, _target):
    """Prevent normal ORM code from deleting an immutable ledger row."""
    raise ValueError("TrustLedger entries are append-only and cannot be deleted")
