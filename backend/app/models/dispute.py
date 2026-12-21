"""
Dispute model for handling worker disputes.
"""
import uuid
from datetime import datetime
from sqlalchemy import String, ForeignKey, DateTime, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class Dispute(Base):
    """Dispute raised by workers on specific entries."""
    
    __tablename__ = "disputes"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    worker_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    related_entry_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)  # Can be any entity ID
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="open", nullable=False)  # open | reviewing | resolved
    resolved_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    resolution_notes: Mapped[str] = mapped_column(Text, nullable=True)
    raised_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    resolved_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    
    def __repr__(self) -> str:
        return f"<Dispute(id={self.id}, worker_id={self.worker_id}, status={self.status})>"
