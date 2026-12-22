"""
User, authentication, and device schemas.
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, field_validator


class UserCreate(BaseModel):
    """Schema for creating a new user."""
    name: str = Field(..., min_length=1, max_length=255)
    phone: str = Field(..., min_length=10, max_length=20)
    role: str = Field(..., pattern="^(worker|supervisor|admin)$")
    password: str = Field(..., min_length=4)
    pin: Optional[str] = Field(None, min_length=4, max_length=6)
    site_id: Optional[str] = None
    public_key: Optional[str] = None


class UserUpdate(BaseModel):
    """Schema for updating user."""
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    site_id: Optional[str] = None
    active: Optional[bool] = None


class UserResponse(BaseModel):
    """Schema for user response."""
    id: str
    name: str
    phone: str
    role: str
    site_id: Optional[str]
    active: bool
    created_at: datetime
    
    model_config = {"from_attributes": True}


class UserLogin(BaseModel):
    """Schema for user login."""
    phone: str = Field(..., min_length=10, max_length=20)
    password: str = Field(..., min_length=4)


class Token(BaseModel):
    """Schema for JWT token response."""
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse


class RefreshTokenRequest(BaseModel):
    """Schema for refresh token request body."""
    refresh_token: str


class DeviceRegister(BaseModel):
    """Schema for device registration."""
    fingerprint: str = Field(..., min_length=1)
    public_key: Optional[str] = None


class DeviceResponse(BaseModel):
    """Schema for device response."""
    id: str
    user_id: str
    fingerprint: str
    registered_at: datetime
    last_synced_at: Optional[datetime]
    
    model_config = {"from_attributes": True}
