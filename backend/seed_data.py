"""
Seed database with sample data for development and testing.
"""
import asyncio
from datetime import datetime, date, timedelta
from decimal import Decimal
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import AsyncSessionLocal, init_db
from app.models.user import User, Site
from app.models.wage import WagePolicy, Advance
from app.models.attendance import AttendanceEvent
from app.core.security import hash_password
from app.services import trust_ledger


async def seed_database():
    """Seed database with sample data."""
    print("Initializing database...")
    await init_db()
    trust_ledger.init_server_key()
    
    async with AsyncSessionLocal() as db:
        print("Creating sites...")
        
        # Create sites
        site1 = Site(
            name="Construction Site A",
            location="Delhi NCR"
        )
        site2 = Site(
            name="Manufacturing Unit B",
            location="Mumbai"
        )
        db.add_all([site1, site2])
        await db.flush()
        
        print("Creating users...")
        
        # Create admin
        admin = User(
            name="Admin User",
            phone="9000000000",
            role="admin",
            password_hash=hash_password("admin1234"),
            pin_hash=hash_password("1234"),
            active=True
        )
        db.add(admin)
        await db.flush()
        
        # Create supervisor
        supervisor = User(
            name="Supervisor Kumar",
            phone="9000000001",
            role="supervisor",
            password_hash=hash_password("super1234"),
            pin_hash=hash_password("1234"),
            site_id=site1.id,
            active=True
        )
        db.add(supervisor)
        await db.flush()
        
        # Update site1 supervisor
        site1.supervisor_id = supervisor.id
        
        # Create workers
        workers = []
        worker_names = [
            "Rajesh Kumar", "Amit Singh", "Priya Sharma", 
            "Suresh Patel", "Deepak Verma"
        ]
        
        for i, name in enumerate(worker_names):
            worker = User(
                name=name,
                phone=f"900000100{i}",
                role="worker",
                password_hash=hash_password("worker1234"),
                pin_hash=hash_password("1234"),
                site_id=site1.id,
                active=True
            )
            workers.append(worker)
            db.add(worker)
        
        await db.flush()
        
        print("Creating wage policies...")
        
        # Create wage policy
        policy = WagePolicy(
            site_id=site1.id,
            wage_type="daily",
            base_rate=Decimal("500.00"),
            overtime_multiplier=Decimal("1.5"),
            effective_from=date.today() - timedelta(days=30),
            created_by=admin.id
        )
        db.add(policy)
        
        # Piece rate policy
        piece_policy = WagePolicy(
            site_id=site1.id,
            wage_type="piece_rate",
            base_rate=Decimal("5.50"),
            overtime_multiplier=Decimal("1.0"),
            task_type="Brick laying",
            effective_from=date.today() - timedelta(days=30),
            created_by=admin.id
        )
        db.add(piece_policy)
        
        await db.flush()
        
        print("Creating attendance events...")
        
        # Create some attendance events for the last 7 days
        for day_offset in range(7):
            work_date = datetime.now() - timedelta(days=day_offset)
            
            for worker in workers[:3]:  # Only for first 3 workers
                # Check-in
                event = AttendanceEvent(
                    worker_id=worker.id,
                    site_id=site1.id,
                    recorded_by=supervisor.id,
                    client_event_id=f"seed_{worker.id}_{day_offset}_in",
                    event_type="check_in",
                    device_timestamp=work_date.replace(hour=8, minute=0),
                    server_received_at=work_date.replace(hour=8, minute=0)
                )
                db.add(event)
                
                # Append to ledger
                await trust_ledger.append_ledger_entry(
                    db=db,
                    entity_type="attendance",
                    entity_id=event.id,
                    event_type="check_in",
                    payload={
                        "worker_id": worker.id,
                        "site_id": site1.id,
                        "event_type": "check_in",
                        "device_timestamp": work_date.isoformat()
                    },
                    signed_by=supervisor.id,
                    client_event_id=event.client_event_id
                )
        
        print("Creating advances...")
        
        # Create an advance
        advance = Advance(
            worker_id=workers[0].id,
            approved_by=supervisor.id,
            client_event_id="seed_advance_1",
            amount=Decimal("2000.00"),
            reason="Medical emergency",
            given_on=date.today() - timedelta(days=5)
        )
        db.add(advance)
        await db.flush()
        
        # Append to ledger
        await trust_ledger.append_ledger_entry(
            db=db,
            entity_type="advance",
            entity_id=advance.id,
            event_type="given",
            payload={
                "worker_id": advance.worker_id,
                "amount": str(advance.amount),
                "reason": advance.reason,
                "given_on": advance.given_on.isoformat()
            },
            signed_by=supervisor.id,
            client_event_id=advance.client_event_id
        )
        
        await db.commit()
        
        print("\n=== Seed Data Created Successfully ===")
        print(f"Admin: phone=9000000000, password=admin1234")
        print(f"Supervisor: phone=9000000001, password=super1234")
        print(f"Workers: phone=9000001000-9000001004, password=worker1234")
        print(f"Sites: {site1.name}, {site2.name}")
        print(f"Wage Policies: Daily (₹500), Piece Rate (₹5.50/unit)")
        print(f"Sample attendance and advance data created")
        print("=====================================\n")


if __name__ == "__main__":
    asyncio.run(seed_database())
