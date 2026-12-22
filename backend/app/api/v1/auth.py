"""
Authentication API endpoints.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import (
    verify_password, create_access_token, create_refresh_token,
    decode_token, get_current_user
)
from app.crud import user as crud_user
from app.schemas.user import UserLogin, Token, UserResponse, DeviceRegister, DeviceResponse, RefreshTokenRequest
from app.models.user import User, Device

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=Token)
async def login(
    credentials: UserLogin,
    db: AsyncSession = Depends(get_db)
):
    """
    User login with phone and password.

    Returns JWT access and refresh tokens.
    """
    # Get user by phone
    user = await crud_user.get_by_phone(db, credentials.phone)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid phone or password"
        )

    # Verify password
    if not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid phone or password"
        )

    # Check if user is active
    if not user.active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated"
        )

    # Create tokens
    token_data = {"sub": user.id, "role": user.role}
    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token(token_data)

    return Token(
        access_token=access_token,
        refresh_token=refresh_token,
        user=UserResponse.model_validate(user)
    )


@router.post("/refresh", response_model=dict)
async def refresh_token(
    body: RefreshTokenRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Refresh access token using refresh token.

    Expects a JSON body: {"refresh_token": "<token>"}
    """
    payload = decode_token(body.refresh_token)

    if payload.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token"
        )

    user_id = payload.get("sub")
    user = await crud_user.get_by_id(db, user_id)

    if not user or not user.active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive"
        )

    # Create new access token
    token_data = {"sub": user.id, "role": user.role}
    new_access_token = create_access_token(token_data)

    return {
        "access_token": new_access_token,
        "token_type": "bearer"
    }


@router.get("/me", response_model=UserResponse)
async def get_current_user_info(
    current_user: User = Depends(get_current_user)
):
    """Get current authenticated user information."""
    return UserResponse.model_validate(current_user)


@router.post("/device", response_model=DeviceResponse)
async def register_device(
    device_data: DeviceRegister,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Register a device for offline sync.

    Idempotent on `fingerprint` (unique in the DB): a browser/app re-registering
    the same device fingerprint (e.g. on every login) gets back the same
    Device row instead of hitting a duplicate-key error.
    """
    existing = await db.execute(select(Device).where(Device.fingerprint == device_data.fingerprint))
    device = existing.scalar_one_or_none()

    if device is None:
        device = Device(
            user_id=current_user.id,
            fingerprint=device_data.fingerprint
        )
        db.add(device)
    elif device.user_id != current_user.id:
        # A fingerprint identifies a physical/browser device. Reassigning it
        # from a different account would let that account impersonate a
        # registered sync device, so ownership changes require an explicit
        # admin recovery workflow rather than silent re-registration.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This device fingerprint is already registered to another account",
        )

    # Update the account-held public key only for the owner of this device.
    # Signature format/verification is handled by SyncBridge when a client
    # chooses to send a signed event.
    if device_data.public_key:
        current_user.public_key = device_data.public_key

    await db.flush()
    await db.refresh(device)

    return DeviceResponse.model_validate(device)
