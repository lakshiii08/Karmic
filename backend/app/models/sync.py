"""
Sync outbox model for offline synchronization.
"""
import uuid
from datetime import datetime
from sqlalchemy import String, ForeignKey, DateTime, JSON
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class SyncOutbox(Base):
    """
    Sync outbox for tracking offline events during synchronization.
    """
    
    __tablename__ = "sync_outbox"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    device_id: Mapped[str] = mapped_column(String(36), ForeignKey("devices.id"), nullable=False)
    client_event_id: Mapped[str] = mapped_column(String(36), unique=True, nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False)  # pending | applied | conflict | rejected | resolved
    server_entry_id: Mapped[str] = mapped_column(String(36), nullable=True)  # FK to ledger_entries.id
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    # Conflict-resolution bookkeeping. The original conflicting row is never
    # edited beyond these fields — payload/entity_type/client_event_id stay
    # exactly as first recorded, per "originals SHALL remain untouched and visible".
    resolved_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    resolution: Mapped[str] = mapped_column(String(20), nullable=True)  # keep_existing | apply_new
    resolution_notes: Mapped[str] = mapped_column(String(500), nullable=True)
    resolved_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    
    def __repr__(self) -> str:
        return f"<SyncOutbox(id={self.id}, client_event_id={self.client_event_id}, status={self.status})>"
