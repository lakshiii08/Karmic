"""
CRUD operations for User model.
"""
from typing import Optional, List
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.user import User
from app.schemas.user import UserCreate, UserUpdate
from app.core.security import hash_password


async def get_by_id(db: AsyncSession, user_id: str) -> Optional[User]:
    """Get user by ID."""
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def get_by_phone(db: AsyncSession, phone: str) -> Optional[User]:
    """Get user by phone number."""
    result = await db.execute(select(User).where(User.phone == phone))
    return result.scalar_one_or_none()


async def get_by_site(db: AsyncSession, site_id: str, role: Optional[str] = None) -> List[User]:
    """Get users by site, optionally filtered by role."""
    query = select(User).where(User.site_id == site_id, User.active == True)
    if role:
        query = query.where(User.role == role)
    result = await db.execute(query)
    return list(result.scalars().all())


async def get_all(
    db: AsyncSession, 
    skip: int = 0, 
    limit: int = 100,
    role: Optional[str] = None,
    active: Optional[bool] = None
) -> List[User]:
    """Get all users with optional filters."""
    query = select(User)
    if role:
        query = query.where(User.role == role)
    if active is not None:
        query = query.where(User.active == active)
    query = query.offset(skip).limit(limit)
    result = await db.execute(query)
    return list(result.scalars().all())


async def create(db: AsyncSession, user_in: UserCreate) -> User:
    """Create a new user."""
    user = User(
        name=user_in.name,
        phone=user_in.phone,
        role=user_in.role,
        password_hash=hash_password(user_in.password),
        pin_hash=hash_password(user_in.pin) if user_in.pin else None,
        site_id=user_in.site_id,
        public_key=user_in.public_key,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)
    return user


async def update(db: AsyncSession, user_id: str, user_in: UserUpdate) -> Optional[User]:
    """Update a user."""
    user = await get_by_id(db, user_id)
    if not user:
        return None
    
    update_data = user_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(user, field, value)
    
    await db.flush()
    await db.refresh(user)
    return user


async def deactivate(db: AsyncSession, user_id: str) -> Optional[User]:
    """Deactivate a user (soft delete)."""
    user = await get_by_id(db, user_id)
    if not user:
        return None
    
    user.active = False
    await db.flush()
    await db.refresh(user)
    return user
