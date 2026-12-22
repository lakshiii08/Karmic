"""
Seed the real PostgreSQL database with demo data for development/integration
testing. Safe to re-run: it wipes and recreates the schema first, so there is
never duplicate or half-applied seed data.

Usage (from backend/, with the venv active):
    python seed_data.py
"""
import sys
import asyncio
import random
from datetime import datetime, date, timedelta
from decimal import Decimal

# psycopg's async mode rejects Windows' default ProactorEventLoop.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from app.core.database import AsyncSessionLocal, Base, engine
from app.models.user import User, Site, Device
from app.models.wage import WagePolicy, Advance, Deduction, Payment
from app.models.attendance import AttendanceEvent, PieceRateEntry, OvertimeEntry
from app.models.dispute import Dispute
from app.core.security import hash_password
from app.services import trust_ledger, wage_engine


SITE_DEFS = [
    {"name": "Horizon Towers", "location": "Sector 62, Noida"},
    {"name": "Riverside Residency", "location": "Mahim, Mumbai"},
    {"name": "GreenFields Warehouse", "location": "Whitefield, Bengaluru"},
]

SUPERVISOR_NAMES = ["Ramesh Yadav", "Anita Fernandes", "Suresh Gowda"]

WORKER_NAMES = [
    "Arjun Mehta", "Geeta Devi", "Vikram Singh", "Lata Rao", "Mohan Lal", "Sita Kumari",
    "Rajesh Patil", "Kavita Joshi", "Imran Khan", "Pooja Nair", "Sanjay Verma", "Meena Shah",
    "Deepak Chauhan", "Anjali Reddy", "Manoj Tiwari", "Rekha Iyer", "Vijay Kumar", "Sunita Bhatt",
]

TASK_TYPES = ["Brick laying", "Plastering", "Painting", "Carpentry", "Tile fixing"]


async def reset_schema():
    print("Dropping and recreating all tables...")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)


async def seed_database():
    await reset_schema()
    trust_ledger.init_server_key()

    async with AsyncSessionLocal() as db:
        # ------------------------------------------------------------------
        # Sites
        # ------------------------------------------------------------------
        print("Creating sites...")
        sites = [Site(name=s["name"], location=s["location"]) for s in SITE_DEFS]
        db.add_all(sites)
        await db.flush()

        # ------------------------------------------------------------------
        # Users: 1 admin, 3 supervisors (one per site), 6 workers per site
        # ------------------------------------------------------------------
        print("Creating users...")
        # Credentials are deliberately short numeric strings matching the
        # frontend LoginPage's existing demo-credential hints (ROLE_OPTIONS),
        # so "Use demo credentials" logs straight into the real backend
        # without any change to the login form or its validation.
        admin = User(
            name="Priya Nair", phone="9800000001", role="admin",
            password_hash=hash_password("1234"), pin_hash=hash_password("1234"), active=True
        )
        db.add(admin)
        await db.flush()

        supervisor_passwords = ["1111", "2222", "3333"]
        supervisors = []
        for i, site in enumerate(sites):
            sup = User(
                name=SUPERVISOR_NAMES[i], phone=f"980000001{i + 1}", role="supervisor",
                password_hash=hash_password(supervisor_passwords[i]), pin_hash=hash_password(supervisor_passwords[i]),
                site_id=site.id, active=True
            )
            db.add(sup)
            supervisors.append(sup)
        await db.flush()
        for site, sup in zip(sites, supervisors):
            site.supervisor_id = sup.id
        await db.flush()

        workers = []
        name_idx = 0
        for site in sites:
            for _ in range(6):
                name = WORKER_NAMES[name_idx % len(WORKER_NAMES)]
                name_idx += 1
                wage_type = random.choice(["daily", "daily", "hourly", "piece_rate"])
                worker = User(
                    name=name, phone=f"98111000{name_idx:02d}", role="worker",
                    password_hash=hash_password("0000"), pin_hash=hash_password("0000"),
                    site_id=site.id, active=True
                )
                db.add(worker)
                workers.append((worker, site, wage_type))
        await db.flush()

        # ------------------------------------------------------------------
        # Wage policies: daily + hourly + piece_rate per site, effective 60 days ago
        # ------------------------------------------------------------------
        print("Creating wage policies...")
        policy_start = date.today() - timedelta(days=60)
        policies_by_site = {}
        for site in sites:
            daily = WagePolicy(site_id=site.id, wage_type="daily", base_rate=Decimal("500.00"),
                                overtime_multiplier=Decimal("1.5"), effective_from=policy_start, created_by=admin.id)
            hourly = WagePolicy(site_id=site.id, wage_type="hourly", base_rate=Decimal("60.00"),
                                 overtime_multiplier=Decimal("1.5"), effective_from=policy_start, created_by=admin.id)
            piece = WagePolicy(site_id=site.id, wage_type="piece_rate", base_rate=Decimal("5.50"),
                                overtime_multiplier=Decimal("1.0"), task_type="Brick laying",
                                effective_from=policy_start, created_by=admin.id)
            db.add_all([daily, hourly, piece])
            policies_by_site[site.id] = {"daily": daily, "hourly": hourly, "piece_rate": piece}
        await db.flush()

        # ------------------------------------------------------------------
        # 14 days of attendance + piece-rate + overtime history per worker
        # ------------------------------------------------------------------
        print("Creating 28 days of attendance / piece-rate / overtime history...")
        today = date.today()
        att_ctr = pr_ctr = ot_ctr = 0
        for worker, site, wage_type in workers:
            supervisor = next(s for s, sup_site in zip(supervisors, sites) if sup_site.id == site.id)
            for day_offset in range(28, 0, -1):
                work_date = today - timedelta(days=day_offset)
                roll = random.random()
                event_type = "check_in" if roll < 0.78 else ("half_day" if roll < 0.9 else ("absent" if roll < 0.97 else "leave"))

                ts = datetime.combine(work_date, datetime.min.time()) + timedelta(hours=8)
                att_ctr += 1
                cid = f"seed-att-{att_ctr}"
                event = AttendanceEvent(
                    worker_id=worker.id, site_id=site.id, recorded_by=supervisor.id,
                    client_event_id=cid,
                    event_type=event_type, device_timestamp=ts
                )
                db.add(event)
                await db.flush()
                await trust_ledger.append_ledger_entry(
                    db=db, entity_type="attendance", entity_id=event.id, event_type=event_type,
                    payload={"worker_id": worker.id, "site_id": site.id, "event_type": event_type, "device_timestamp": ts.isoformat()},
                    signed_by=supervisor.id, client_event_id=cid
                )

                if wage_type == "piece_rate" and event_type in ("check_in", "half_day") and random.random() < 0.8:
                    qty = Decimal(random.randint(10, 40))
                    pr_ctr += 1
                    pr_cid = f"seed-pr-{pr_ctr}"
                    entry = PieceRateEntry(
                        worker_id=worker.id, recorded_by=supervisor.id,
                        client_event_id=pr_cid,
                        task_type=random.choice(TASK_TYPES), quantity=qty,
                        rate_snapshot=policies_by_site[site.id]["piece_rate"].base_rate,
                        work_date=work_date, verified_by=supervisor.id
                    )
                    db.add(entry)
                    await db.flush()
                    await trust_ledger.append_ledger_entry(
                        db=db, entity_type="piece_rate", entity_id=entry.id, event_type="created",
                        payload={"worker_id": worker.id, "task_type": entry.task_type, "quantity": str(qty),
                                 "rate_snapshot": str(entry.rate_snapshot), "work_date": work_date.isoformat()},
                        signed_by=supervisor.id, client_event_id=pr_cid
                    )

                if wage_type != "piece_rate" and event_type == "check_in" and random.random() < 0.25:
                    hours = Decimal(random.choice(["1.50", "2.00", "3.00"]))
                    ot_ctr += 1
                    ot_cid = f"seed-ot-{ot_ctr}"
                    entry = OvertimeEntry(
                        worker_id=worker.id, client_event_id=ot_cid,
                        hours=hours, work_date=work_date, approved_by=supervisor.id
                    )
                    db.add(entry)
                    await db.flush()
                    await trust_ledger.append_ledger_entry(
                        db=db, entity_type="overtime", entity_id=entry.id, event_type="approved",
                        payload={"worker_id": worker.id, "hours": str(hours), "work_date": work_date.isoformat()},
                        signed_by=supervisor.id, client_event_id=ot_cid
                    )
        await db.flush()

        # ------------------------------------------------------------------
        # Advances & deductions for a handful of workers
        # ------------------------------------------------------------------
        print("Creating advances and deductions...")
        advance_reasons = ["Family medical expense", "Festival advance", "Travel home", "Tool purchase", "Rent shortfall"]
        sample_workers = [w for w, _, _ in workers][:5]
        advances = []
        for i, worker in enumerate(sample_workers):
            site_sup = next(s for s, sup_site in zip(supervisors, sites) if sup_site.id == worker.site_id)
            cid = f"seed-adv-{i}"
            advance = Advance(
                worker_id=worker.id, approved_by=site_sup.id, client_event_id=cid,
                amount=Decimal(random.choice(["1500.00", "2000.00", "2500.00", "3000.00", "4000.00"])),
                reason=advance_reasons[i % len(advance_reasons)], given_on=today - timedelta(days=20 + i * 5)
            )
            db.add(advance)
            await db.flush()
            await trust_ledger.append_ledger_entry(
                db=db, entity_type="advance", entity_id=advance.id, event_type="given",
                payload={"worker_id": advance.worker_id, "amount": str(advance.amount), "reason": advance.reason,
                         "given_on": advance.given_on.isoformat()},
                signed_by=site_sup.id, client_event_id=cid
            )
            advances.append(advance)
        await db.flush()

        for i, advance in enumerate(advances[:4]):
            ded_cid = f"seed-ded-{i}"
            deduction = Deduction(
                worker_id=advance.worker_id, linked_advance_id=advance.id, client_event_id=ded_cid,
                amount=(advance.amount / 2).quantize(Decimal("0.01")), reason="Advance recovery",
                applied_on=today - timedelta(days=5 + i)
            )
            db.add(deduction)
            await db.flush()
            await trust_ledger.append_ledger_entry(
                db=db, entity_type="deduction", entity_id=deduction.id, event_type="applied",
                payload={"worker_id": deduction.worker_id, "linked_advance_id": deduction.linked_advance_id,
                         "amount": str(deduction.amount), "reason": deduction.reason, "applied_on": deduction.applied_on.isoformat()},
                signed_by=admin.id, client_event_id=ded_cid
            )
        await db.flush()

        # ------------------------------------------------------------------
        # Payments + wage statements for the previous (closed) fortnight
        # ------------------------------------------------------------------
        print("Generating wage statements and payments for the previous period...")
        prev_period_start = today - timedelta(days=28)
        prev_period_end = today - timedelta(days=15)
        pay_ctr = 0
        for worker, site, wage_type in workers:
            full_days, half_days = await wage_engine.count_attendance_days(db, worker.id, prev_period_start, prev_period_end)
            gross = Decimal("0")
            if wage_type != "piece_rate":
                gross = wage_engine.compute_daily_gross(full_days, half_days, policies_by_site[site.id]["daily"].base_rate)

            piece_entries = await wage_engine.get_piece_rate_entries(db, worker.id, prev_period_start, prev_period_end)
            piece_rate_pay = wage_engine.compute_piece_rate_pay(
                [{"quantity": e.quantity, "rate_snapshot": e.rate_snapshot} for e in piece_entries]
            )
            overtime_hours = await wage_engine.get_overtime_hours(db, worker.id, prev_period_start, prev_period_end)
            overtime_pay = wage_engine.compute_overtime_pay(
                overtime_hours, policies_by_site[site.id]["hourly"].base_rate,
                policies_by_site[site.id]["hourly"].overtime_multiplier
            )
            net = wage_engine.compute_net(gross, overtime_pay, piece_rate_pay, Decimal("0"), Decimal("0"))

            if net > 0:
                method = random.choice(["cash", "bank_transfer", "upi"])
                pay_ctr += 1
                pay_cid = f"seed-pay-{pay_ctr}"
                payment = Payment(
                    worker_id=worker.id, client_event_id=pay_cid,
                    amount=net, period_start=prev_period_start, period_end=prev_period_end,
                    method=method, paid_at=datetime.combine(prev_period_end, datetime.min.time()) + timedelta(hours=18)
                )
                db.add(payment)
                await db.flush()
                await trust_ledger.append_ledger_entry(
                    db=db, entity_type="payment", entity_id=payment.id, event_type="recorded",
                    payload={"worker_id": payment.worker_id, "amount": str(payment.amount),
                             "period_start": payment.period_start.isoformat(), "period_end": payment.period_end.isoformat(),
                             "method": payment.method},
                    signed_by=admin.id, client_event_id=pay_cid
                )
        await db.flush()

        # ------------------------------------------------------------------
        # A couple of sample disputes
        # ------------------------------------------------------------------
        print("Creating sample disputes...")
        piece_rate_workers = [w for w, _, wt in workers if wt == "piece_rate"]
        if piece_rate_workers:
            sample = piece_rate_workers[0]
            stmt = await db.execute(
                PieceRateEntry.__table__.select().where(PieceRateEntry.worker_id == sample.id).limit(1)
            )
            row = stmt.first()
            if row:
                db.add(Dispute(
                    worker_id=sample.id, related_entry_id=row.id,
                    description="Quantity logged is lower than what I actually completed — I counted more units.",
                    status="open"
                ))

        await db.commit()

        print("\n=== Seed Data Created Successfully ===")
        print("These match the frontend LoginPage's built-in demo-credential hints exactly:")
        print("Admin:       phone=9800000001  password=1234")
        print("Supervisors: phone=9800000011 (pw 1111) / 9800000012 (pw 2222) / 9800000013 (pw 3333) — one per site")
        print(f"Workers:     phone=9811100001..{name_idx:02d}  password=0000")
        print(f"Sites: {', '.join(s['name'] for s in SITE_DEFS)}")
        print("=====================================\n")


if __name__ == "__main__":
    asyncio.run(seed_database())
