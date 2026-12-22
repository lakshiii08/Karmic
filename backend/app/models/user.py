"""
User, Site, and Device models.
"""
import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, ForeignKey, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class User(Base):
    """User model for workers, supervisors, and admins."""
    
    __tablename__ = "users"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # worker | supervisor | admin
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    pin_hash: Mapped[str] = mapped_column(String(255), nullable=True)
    public_key: Mapped[str] = mapped_column(String(255), nullable=True)  # Ed25519 public key
    site_id: Mapped[str] = mapped_column(String(36), ForeignKey("sites.id", name="fk_users_site_id", use_alter=True), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    # Relationships
    site: Mapped["Site"] = relationship("Site", back_populates="users", foreign_keys=[site_id])
    devices: Mapped[list["Device"]] = relationship("Device", back_populates="user", cascade="all, delete-orphan")
    
    def __repr__(self) -> str:
        return f"<User(id={self.id}, name={self.name}, role={self.role})>"


class Site(Base):
    """Site/worksite model."""
    
    __tablename__ = "sites"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    supervisor_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", name="fk_sites_supervisor_id", use_alter=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    # Relationships
    users: Mapped[list["User"]] = relationship("User", back_populates="site", foreign_keys=[User.site_id])
    supervisor: Mapped["User"] = relationship("User", foreign_keys=[supervisor_id])
    
    def __repr__(self) -> str:
        return f"<Site(id={self.id}, name={self.name})>"


class Device(Base):
    """Device registration model for offline sync."""
    
    __tablename__ = "devices"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    fingerprint: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    last_synced_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    registered_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    
    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="devices")
    
    def __repr__(self) -> str:
        return f"<Device(id={self.id}, user_id={self.user_id})>"
