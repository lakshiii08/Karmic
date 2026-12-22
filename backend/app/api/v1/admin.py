"""
Admin API endpoints - user management, sites, policies, dashboard.
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import require_roles
from app.models.user import User, Site
from app.models.wage import WagePolicy
from app.schemas.user import UserCreate, UserUpdate, UserResponse
from app.schemas.site import SiteCreate, SiteResponse
from app.schemas.wage import WagePolicyCreate, WagePolicyResponse
from app.crud import user as crud_user
from app.services import trust_ledger

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post("/workers", response_model=UserResponse)
async def create_worker(
    user_data: UserCreate,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Create a new worker."""
    # Check if phone already exists
    existing = await crud_user.get_by_phone(db, user_data.phone)
    if existing:
        raise HTTPException(status_code=400, detail="Phone number already registered")
    
    user = await crud_user.create(db, user_data)
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="worker",
        entity_id=user.id,
        event_type="WORKER_CREATED",
        payload={"worker_id": user.id, "name": user.name, "phone": user.phone, "role": user.role, "site_id": user.site_id},
        signed_by=current_user.id,
    )
    return UserResponse.model_validate(user)


@router.get("/workers", response_model=List[UserResponse])
async def list_workers(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    role: str | None = None,
    site_id: str | None = None,
    current_user: User = Depends(require_roles(["admin", "supervisor"])),
    db: AsyncSession = Depends(get_db)
):
    """List all workers. Supervisors are restricted to their own site."""
    effective_site_id = site_id
    if current_user.role == "supervisor":
        # A supervisor may never see another site's roster, regardless of
        # what site_id was requested.
        effective_site_id = current_user.site_id

    users = await crud_user.get_all(db, skip=skip, limit=limit, role=role)
    if effective_site_id:
        users = [u for u in users if u.site_id == effective_site_id]
    return [UserResponse.model_validate(u) for u in users]


@router.patch("/workers/{user_id}", response_model=UserResponse)
async def update_worker(
    user_id: str,
    user_data: UserUpdate,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Update a worker."""
    user = await crud_user.update(db, user_id, user_data)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="worker",
        entity_id=user.id,
        event_type="WORKER_UPDATED",
        payload={"worker_id": user.id, "name": user.name, "site_id": user.site_id, "active": user.active},
        signed_by=current_user.id,
    )
    return UserResponse.model_validate(user)


@router.delete("/workers/{user_id}", response_model=UserResponse)
async def deactivate_worker(
    user_id: str,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Deactivate a worker (soft delete)."""
    user = await crud_user.deactivate(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="worker",
        entity_id=user.id,
        event_type="WORKER_DEACTIVATED",
        payload={"worker_id": user.id, "active": False},
        signed_by=current_user.id,
    )
    return UserResponse.model_validate(user)


@router.post("/sites", response_model=SiteResponse)
async def create_site(
    site_data: SiteCreate,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Create a new site."""
    site = Site(
        name=site_data.name,
        location=site_data.location,
        supervisor_id=site_data.supervisor_id
    )
    db.add(site)
    await db.flush()
    await db.refresh(site)
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="site",
        entity_id=site.id,
        event_type="SITE_CREATED",
        payload={"site_id": site.id, "name": site.name, "location": site.location, "supervisor_id": site.supervisor_id},
        signed_by=current_user.id,
    )
    return SiteResponse.model_validate(site)


@router.get("/sites", response_model=List[SiteResponse])
async def list_sites(
    current_user: User = Depends(require_roles(["admin", "supervisor"])),
    db: AsyncSession = Depends(get_db)
):
    """List all sites."""
    stmt = select(Site)
    result = await db.execute(stmt)
    sites = list(result.scalars().all())
    return [SiteResponse.model_validate(s) for s in sites]


@router.post("/wage-policies", response_model=WagePolicyResponse)
async def create_wage_policy(
    policy_data: WagePolicyCreate,
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Create a new wage policy."""
    policy = WagePolicy(
        site_id=policy_data.site_id,
        wage_type=policy_data.wage_type,
        base_rate=policy_data.base_rate,
        overtime_multiplier=policy_data.overtime_multiplier,
        task_type=policy_data.task_type,
        effective_from=policy_data.effective_from,
        created_by=current_user.id
    )
    db.add(policy)
    await db.flush()
    await db.refresh(policy)
    await trust_ledger.append_ledger_entry(
        db=db,
        entity_type="policy_change",
        entity_id=policy.id,
        event_type="WAGE_POLICY_CREATED",
        payload={
            "policy_id": policy.id,
            "site_id": policy.site_id,
            "wage_type": policy.wage_type,
            "base_rate": str(policy.base_rate),
            "overtime_multiplier": str(policy.overtime_multiplier),
            "task_type": policy.task_type,
            "effective_from": policy.effective_from.isoformat(),
        },
        signed_by=current_user.id,
    )
    return WagePolicyResponse.model_validate(policy)


@router.get("/wage-policies", response_model=List[WagePolicyResponse])
async def list_wage_policies(
    site_id: str | None = None,
    current_user: User = Depends(require_roles(["admin", "supervisor"])),
    db: AsyncSession = Depends(get_db)
):
    """List wage policies, optionally filtered by site. Supervisors are restricted to their own site."""
    effective_site_id = site_id
    if current_user.role == "supervisor":
        effective_site_id = current_user.site_id

    stmt = select(WagePolicy).order_by(WagePolicy.effective_from.desc())
    if effective_site_id:
        stmt = stmt.where(WagePolicy.site_id == effective_site_id)
    result = await db.execute(stmt)
    policies = list(result.scalars().all())
    return [WagePolicyResponse.model_validate(p) for p in policies]


@router.get("/dashboard")
async def get_dashboard_stats(
    current_user: User = Depends(require_roles(["admin"])),
    db: AsyncSession = Depends(get_db)
):
    """Get admin dashboard statistics."""
    from app.models.attendance import AttendanceEvent
    from app.models.wage import Advance, WageStatement
    
    # Count totals
    total_workers = await db.scalar(select(func.count(User.id)).where(User.role == "worker"))
    total_sites = await db.scalar(select(func.count(Site.id)))
    total_work_logs = await db.scalar(select(func.count(AttendanceEvent.id)))
    
    # Sum advances and wages
    total_advances = await db.scalar(select(func.sum(Advance.amount))) or 0
    total_wages = await db.scalar(select(func.sum(WageStatement.net))) or 0
    
    return {
        "total_workers": total_workers or 0,
        "total_sites": total_sites or 0,
        "total_work_logs": total_work_logs or 0,
        "total_advances": float(total_advances),
        "total_wages_paid": float(total_wages)
    }
