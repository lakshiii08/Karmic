"""SyncBridge: authenticated, typed, retry-safe offline synchronization.

The browser owns offline storage. This service validates each queued event,
creates the same typed work-log records as online routes, appends one
TrustLedger event, and records an idempotency outcome. It never accepts opaque
payloads as ledger-only events because that would bypass normal work-log
validation and wage-engine projections.
"""
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Optional

from pydantic import ValidationError
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.attendance import AttendanceEvent, OvertimeEntry, PieceRateEntry
from app.models.ledger import LedgerEntry
from app.models.sync import SyncOutbox
from app.models.user import Device, User
from app.schemas.attendance import AttendanceEventCreate, OvertimeEntryCreate, PieceRateEntryCreate
from app.services import trust_ledger

SYNC_ENTITY_TYPES = {"attendance", "piece_rate", "overtime"}
ATTENDANCE_STATUS_EVENTS = {"check_in", "absent", "half_day", "leave"}


class SyncRejectedError(ValueError):
    """An event that is valid HTTP but cannot safely be applied."""


async def _acquire_event_lock(db: AsyncSession, client_event_id: str) -> None:
    """Serialize same-ID deliveries on PostgreSQL; other dialects use unique constraints."""
    bind = db.get_bind()
    if bind.dialect.name == "postgresql":
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:event_id))"), {"event_id": client_event_id})


async def _get_owned_device(db: AsyncSession, device_id: str, current_user: User) -> Device:
    device = await db.get(Device, device_id)
    if not device:
        raise SyncRejectedError("Unknown device. Register this device before synchronizing.")
    if device.user_id != current_user.id:
        raise SyncRejectedError("This device is not registered to the authenticated user.")
    return device


async def _find_duplicate(db: AsyncSession, client_event_id: str) -> tuple[Optional[SyncOutbox], Optional[LedgerEntry]]:
    outbox_result = await db.execute(select(SyncOutbox).where(SyncOutbox.client_event_id == client_event_id))
    outbox = outbox_result.scalar_one_or_none()
    ledger_result = await db.execute(select(LedgerEntry).where(LedgerEntry.client_event_id == client_event_id).limit(1))
    return outbox, ledger_result.scalar_one_or_none()


def _copy_payload_with_aliases(payload: dict[str, Any]) -> dict[str, Any]:
    """Accept existing camelCase browser payloads while normalizing server-side."""
    normalized = dict(payload)
    aliases = {
        "workerId": "worker_id",
        "siteId": "site_id",
        "eventType": "event_type",
        "deviceTimestamp": "device_timestamp",
        "deviceId": "device_id",
        "taskType": "task_type",
        "rateSnapshot": "rate_snapshot",
        "workDate": "work_date",
    }
    for old, new in aliases.items():
        if new not in normalized and old in normalized:
            normalized[new] = normalized[old]
    return normalized


def _to_datetime(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime.combine(value, time.min)
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return None


def _to_date(value: Any) -> Optional[date]:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    parsed = _to_datetime(value)
    return parsed.date() if parsed else None


def _as_utc_naive(value: datetime) -> datetime:
    """Normalize a timestamp for safe comparison with server UTC."""
    if value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def _validate_client_timestamp(value: Optional[datetime], field_name: str, server_received_at: datetime) -> None:
    """Preserve offline timestamps but reject implausible future device clocks."""
    if value is None:
        return
    if _as_utc_naive(value) > server_received_at + timedelta(hours=24):
        raise SyncRejectedError(f"{field_name} is more than 24 hours ahead of the server clock")


async def _worker_for_payload(db: AsyncSession, payload: dict[str, Any]) -> User:
    worker_id = payload.get("worker_id")
    if not isinstance(worker_id, str):
        raise SyncRejectedError("worker_id is required")
    worker = await db.get(User, worker_id)
    if not worker or worker.role != "worker":
        raise SyncRejectedError("The referenced worker does not exist")
    if not worker.active:
        raise SyncRejectedError("The referenced worker is inactive")
    return worker


def _authorise_worklog(current_user: User, worker: User, entity_type: str, event_type: Optional[str] = None) -> None:
    """Apply the normal role/site rules before an offline event can be written."""
    if current_user.role == "admin":
        return
    if current_user.role == "supervisor":
        if not current_user.site_id or current_user.site_id != worker.site_id:
            raise SyncRejectedError("Supervisors may only synchronize work logs for workers at their own site")
        return
    if current_user.role == "worker" and entity_type == "attendance" and event_type == "ack" and worker.id == current_user.id:
        return
    raise SyncRejectedError("This role is not authorized to synchronize this work-log event")


def _normalized_metadata(
    payload: dict[str, Any],
    original_event_at: Optional[datetime],
    client_submitted_at: Optional[datetime],
) -> tuple[dict[str, Any], Optional[datetime], Optional[datetime]]:
    """Put original/client timestamps into the auditable payload without fabricating them."""
    normalized = dict(payload)
    if original_event_at:
        normalized["original_event_at"] = original_event_at.isoformat()
    if client_submitted_at:
        normalized["client_submitted_at"] = client_submitted_at.isoformat()
    return normalized, original_event_at, client_submitted_at


async def _normalize_event(
    db: AsyncSession,
    *,
    entity_type: str,
    payload: dict[str, Any],
    client_event_id: str,
    device_id: str,
    original_event_at: Optional[datetime],
    client_submitted_at: Optional[datetime],
) -> tuple[dict[str, Any], Any, User, Optional[datetime], Optional[datetime]]:
    """Normalize aliases, validate with existing Pydantic work-log schemas, and derive a conflict key."""
    if entity_type not in SYNC_ENTITY_TYPES:
        raise SyncRejectedError("Unsupported entity_type")

    raw = _copy_payload_with_aliases(payload)
    raw["client_event_id"] = client_event_id
    worker = await _worker_for_payload(db, raw)

    try:
        if entity_type == "attendance":
            raw.setdefault("site_id", worker.site_id)
            raw["device_id"] = device_id
            if "device_timestamp" not in raw:
                candidate = original_event_at or _to_datetime(raw.get("work_date"))
                if candidate is None:
                    raise SyncRejectedError("attendance requires device_timestamp or original_event_at")
                raw["device_timestamp"] = candidate
            event = AttendanceEventCreate.model_validate(raw)
            if event.site_id != worker.site_id:
                raise SyncRejectedError("attendance site_id must match the worker's assigned site")
            work_date = event.device_timestamp.date()
            ledger_payload = {
                "worker_id": event.worker_id,
                "site_id": event.site_id,
                "event_type": event.event_type,
                "device_timestamp": event.device_timestamp.isoformat(),
                "work_date": work_date.isoformat(),
            }
            event_original_at = original_event_at or event.device_timestamp
        elif entity_type == "piece_rate":
            event = PieceRateEntryCreate.model_validate(raw)
            work_date = event.work_date
            ledger_payload = {
                "worker_id": event.worker_id,
                "task_type": event.task_type,
                "quantity": str(event.quantity),
                "rate_snapshot": str(event.rate_snapshot),
                "work_date": work_date.isoformat(),
            }
            event_original_at = original_event_at or datetime.combine(work_date, time.min)
        else:
            event = OvertimeEntryCreate.model_validate(raw)
            work_date = event.work_date
            ledger_payload = {
                "worker_id": event.worker_id,
                "hours": str(event.hours),
                "work_date": work_date.isoformat(),
            }
            event_original_at = original_event_at or datetime.combine(work_date, time.min)
    except ValidationError as exc:
        # Never include raw Pydantic/internal structures in a sync response.
        messages = "; ".join(error["msg"] for error in exc.errors())
        raise SyncRejectedError(f"Invalid {entity_type} payload: {messages}") from exc

    ledger_payload, _, _ = _normalized_metadata(ledger_payload, event_original_at, client_submitted_at)
    return ledger_payload, event, worker, event_original_at, client_submitted_at


async def _find_conflicting_entry(
    db: AsyncSession,
    *,
    entity_type: str,
    worker_id: str,
    work_date: str,
    device_id: str,
    event_type: Optional[str] = None,
) -> Optional[LedgerEntry]:
    """Find a semantic conflict without blocking legitimate same-day work.

    Attendance status events conflict when a different status already exists
    for the same worker/date, regardless of which device recorded it. This
    protects an approved status from a silent same-device replacement.
    Piece-rate and overtime may legitimately have multiple same-day entries;
    their duplicate protection is the globally unique client_event_id.
    """
    if entity_type != "attendance" or event_type not in ATTENDANCE_STATUS_EVENTS:
        return None

    ledger_date = func.coalesce(
        LedgerEntry.payload["work_date"].as_string(),
        func.substr(LedgerEntry.payload["device_timestamp"].as_string(), 1, 10),
    )
    conditions = [
        LedgerEntry.entity_type == "attendance",
        LedgerEntry.payload["worker_id"].as_string() == worker_id,
        ledger_date == work_date,
        LedgerEntry.payload["event_type"].as_string().in_(ATTENDANCE_STATUS_EVENTS),
        LedgerEntry.payload["event_type"].as_string() != event_type,
    ]
    result = await db.execute(
        select(LedgerEntry).where(and_(*conditions)).order_by(LedgerEntry.seq.desc()).limit(1)
    )
    return result.scalar_one_or_none()


async def _validate_client_signature(
    *,
    current_user: User,
    client_signature: Optional[str],
    client_event_id: str,
    entity_type: str,
    payload: dict[str, Any],
    device_id: str,
    original_event_at: Optional[datetime],
    client_submitted_at: Optional[datetime],
) -> None:
    """Validate an optional Ed25519 device/user signature when supplied."""
    if not client_signature:
        return
    if not current_user.public_key:
        raise SyncRejectedError("A client signature was supplied but no public key is registered")
    digest = trust_ledger.compute_client_event_hash(
        client_event_id=client_event_id,
        entity_type=entity_type,
        payload=payload,
        device_id=device_id,
        original_event_at=original_event_at,
        client_submitted_at=client_submitted_at,
    )
    if not trust_ledger.verify_signature(digest, client_signature, current_user.public_key):
        raise SyncRejectedError("Client signature verification failed")


async def _apply_typed_event(
    db: AsyncSession,
    *,
    entity_type: str,
    event: Any,
    ledger_payload: dict[str, Any],
    current_user: User,
    device_id: str,
    client_event_id: str,
    client_signature: Optional[str],
) -> LedgerEntry:
    """Persist one validated typed record and its one corresponding ledger event."""
    if entity_type == "attendance":
        record = AttendanceEvent(
            worker_id=event.worker_id,
            site_id=event.site_id,
            recorded_by=current_user.id,
            device_id=device_id,
            client_event_id=client_event_id,
            event_type=event.event_type,
            device_timestamp=event.device_timestamp,
        )
        ledger_event_type = "WORK_LOG_ACKNOWLEDGED" if event.event_type == "ack" else "WORK_LOG_SUBMITTED"
    elif entity_type == "piece_rate":
        record = PieceRateEntry(
            worker_id=event.worker_id,
            recorded_by=current_user.id,
            client_event_id=client_event_id,
            task_type=event.task_type,
            quantity=event.quantity,
            rate_snapshot=event.rate_snapshot,
            work_date=event.work_date,
            # Recording offline does not bypass supervisor verification: the
            # authenticated supervisor/admin is still the verifier.
            verified_by=current_user.id,
        )
        ledger_event_type = "WORK_LOG_APPROVED"
    else:
        record = OvertimeEntry(
            worker_id=event.worker_id,
            client_event_id=client_event_id,
            hours=event.hours,
            work_date=event.work_date,
            approved_by=current_user.id,
        )
        ledger_event_type = "WORK_LOG_APPROVED"

    db.add(record)
    await db.flush()
    return await trust_ledger.append_ledger_entry(
        db=db,
        entity_type=entity_type,
        entity_id=record.id,
        event_type=ledger_event_type,
        payload=ledger_payload,
        signed_by=current_user.id,
        device_id=device_id,
        client_event_id=client_event_id,
        client_signature=client_signature,
    )


def _result(
    *,
    client_event_id: str,
    status: str,
    message: Optional[str] = None,
    server_entry_id: Optional[str] = None,
    conflict_id: Optional[str] = None,
    original_event_at: Optional[datetime] = None,
    client_submitted_at: Optional[datetime] = None,
    server_received_at: Optional[datetime] = None,
) -> dict[str, Any]:
    return {
        "client_event_id": client_event_id,
        "status": status,
        "server_entry_id": server_entry_id,
        "conflict_id": conflict_id,
        "original_event_at": original_event_at,
        "client_submitted_at": client_submitted_at,
        "server_received_at": server_received_at,
        "message": message,
    }


async def push_event(
    db: AsyncSession,
    *,
    device_id: str,
    client_event_id: str,
    entity_type: str,
    payload: dict[str, Any],
    current_user: User,
    original_event_at: Optional[datetime] = None,
    client_submitted_at: Optional[datetime] = None,
    client_signature: Optional[str] = None,
) -> dict[str, Any]:
    """Validate and apply one offline event without losing retry safety."""
    server_received_at = datetime.utcnow()
    try:
        await _acquire_event_lock(db, client_event_id)
        device = await _get_owned_device(db, device_id, current_user)
        existing_outbox, existing_ledger = await _find_duplicate(db, client_event_id)
        if existing_outbox:
            if existing_outbox.status == "conflict":
                return _result(
                    client_event_id=client_event_id,
                    status="conflict",
                    conflict_id=existing_outbox.id,
                    server_received_at=existing_outbox.created_at,
                    message="Conflict remains pending administrator resolution",
                )
            return _result(
                client_event_id=client_event_id,
                status="duplicate",
                server_entry_id=existing_outbox.server_entry_id or (existing_ledger.id if existing_ledger else None),
                server_received_at=existing_outbox.created_at,
                message="Event was already processed",
            )
        if existing_ledger:
            return _result(
                client_event_id=client_event_id,
                status="duplicate",
                server_entry_id=existing_ledger.id,
                server_received_at=existing_ledger.created_at,
                message="Event was already processed",
            )

        ledger_payload, event, worker, normalized_original_at, normalized_submitted_at = await _normalize_event(
            db,
            entity_type=entity_type,
            payload=payload,
            client_event_id=client_event_id,
            device_id=device_id,
            original_event_at=original_event_at,
            client_submitted_at=client_submitted_at,
        )
        attendance_type = event.event_type if entity_type == "attendance" else None
        _authorise_worklog(current_user, worker, entity_type, attendance_type)
        _validate_client_timestamp(normalized_original_at, "original_event_at", server_received_at)
        _validate_client_timestamp(normalized_submitted_at, "client_submitted_at", server_received_at)
        await _validate_client_signature(
            current_user=current_user,
            client_signature=client_signature,
            client_event_id=client_event_id,
            entity_type=entity_type,
            payload=ledger_payload,
            device_id=device_id,
            original_event_at=normalized_original_at,
            client_submitted_at=normalized_submitted_at,
        )

        work_date = ledger_payload["work_date"]
        conflict = await _find_conflicting_entry(
            db,
            entity_type=entity_type,
            worker_id=worker.id,
            work_date=work_date,
            device_id=device_id,
            event_type=attendance_type,
        )
        if conflict:
            async with db.begin_nested():
                outbox = SyncOutbox(
                    device_id=device.id,
                    client_event_id=client_event_id,
                    entity_type=entity_type,
                    payload=ledger_payload,
                    status="conflict",
                    created_at=server_received_at,
                )
                db.add(outbox)
                await db.flush()
            return _result(
                client_event_id=client_event_id,
                status="conflict",
                conflict_id=outbox.id,
                original_event_at=normalized_original_at,
                client_submitted_at=normalized_submitted_at,
                server_received_at=outbox.created_at,
                message="Conflict detected; both records are preserved for administrator resolution",
            )

        async with db.begin_nested():
            entry = await _apply_typed_event(
                db,
                entity_type=entity_type,
                event=event,
                ledger_payload=ledger_payload,
                current_user=current_user,
                device_id=device.id,
                client_event_id=client_event_id,
                client_signature=client_signature,
            )
            # Record synchronization separately from the business event. Both
            # writes share the same transaction, and the outbox uniqueness
            # check prevents this event from being duplicated on retries.
            await trust_ledger.append_ledger_entry(
                db=db,
                entity_type="sync",
                entity_id=entry.entity_id,
                event_type="SYNC_COMPLETED",
                payload={
                    "client_event_id": client_event_id,
                    "entity_type": entity_type,
                    "business_ledger_entry_id": entry.id,
                    "server_received_at": server_received_at.isoformat(),
                },
                signed_by=current_user.id,
                device_id=device.id,
            )
            outbox = SyncOutbox(
                device_id=device.id,
                client_event_id=client_event_id,
                entity_type=entity_type,
                payload=ledger_payload,
                status="applied",
                server_entry_id=entry.id,
                created_at=server_received_at,
            )
            db.add(outbox)
            await db.flush()

        device.last_synced_at = datetime.utcnow()
        await db.flush()
        return _result(
            client_event_id=client_event_id,
            status="applied",
            server_entry_id=entry.id,
            original_event_at=normalized_original_at,
            client_submitted_at=normalized_submitted_at,
            server_received_at=outbox.created_at,
        )
    except SyncRejectedError as exc:
        return _result(client_event_id=client_event_id, status="rejected", message=str(exc))
    except IntegrityError:
        # A concurrent unique-constraint winner is a safe duplicate, never a
        # reason to create a second record or leak a database error to clients.
        existing_outbox, existing_ledger = await _find_duplicate(db, client_event_id)
        if existing_outbox or existing_ledger:
            entry_id = (existing_outbox.server_entry_id if existing_outbox else None) or (existing_ledger.id if existing_ledger else None)
            received_at = existing_outbox.created_at if existing_outbox else (existing_ledger.created_at if existing_ledger else None)
            return _result(client_event_id=client_event_id, status="duplicate", server_entry_id=entry_id, server_received_at=received_at)
        return _result(client_event_id=client_event_id, status="rejected", message="The event could not be stored safely")
    except Exception:
        return _result(client_event_id=client_event_id, status="rejected", message="The event could not be processed safely")


async def get_sync_status(db: AsyncSession, client_event_id: str, current_user: User) -> dict[str, Any]:
    """Return persisted status without exposing another user's device queue."""
    result = await db.execute(
        select(SyncOutbox, Device)
        .join(Device, Device.id == SyncOutbox.device_id)
        .where(SyncOutbox.client_event_id == client_event_id)
    )
    row = result.one_or_none()
    if row is None:
        raise SyncRejectedError("Synchronization event not found")
    outbox, device = row
    if current_user.role != "admin" and device.user_id != current_user.id:
        raise SyncRejectedError("Synchronization event is not accessible to this user")
    return {
        "client_event_id": outbox.client_event_id,
        "entity_type": outbox.entity_type,
        "status": outbox.status,
        "server_entry_id": outbox.server_entry_id,
        "conflict_id": outbox.id if outbox.status == "conflict" else None,
        "server_received_at": outbox.created_at,
        "resolved_at": outbox.resolved_at,
    }


async def pull_entries(db: AsyncSession, since_seq: int, limit: int, current_user: User) -> dict[str, Any]:
    """Pull a role-scoped, complete representation of ledger entries after a cursor."""
    stmt = select(LedgerEntry).where(LedgerEntry.seq > since_seq)
    if current_user.role == "worker":
        stmt = stmt.where(or_(
            LedgerEntry.signed_by == current_user.id,
            LedgerEntry.payload["worker_id"].as_string() == current_user.id,
        ))
    elif current_user.role == "supervisor":
        # Supervisors pull entries they authored. Authoritative server-side
        # work-log writes preserve site scoping at creation time.
        stmt = stmt.where(LedgerEntry.signed_by == current_user.id)

    result = await db.execute(stmt.order_by(LedgerEntry.seq).limit(limit))
    entries = list(result.scalars().all())
    return {
        "entries": [
            {
                "seq": entry.seq,
                "id": entry.id,
                "entity_type": entry.entity_type,
                "entity_id": entry.entity_id,
                "event_type": entry.event_type,
                "payload": entry.payload,
                "prev_hash": entry.prev_hash,
                "this_hash": entry.this_hash,
                "server_signature": entry.server_signature,
                "client_signature": entry.client_signature,
                "signed_by": entry.signed_by,
                "device_id": entry.device_id,
                "client_event_id": entry.client_event_id,
                "created_at": entry.created_at.isoformat(),
            }
            for entry in entries
        ],
        "last_seq": entries[-1].seq if entries else since_seq,
        "has_more": len(entries) == limit,
    }


async def find_conflicting_entry(
    db: AsyncSession,
    entity_type: str,
    worker_id: Optional[str],
    work_date: Optional[str],
    new_device_id: str,
    event_type: Optional[str] = None,
) -> Optional[LedgerEntry]:
    """Compatibility helper used by the conflict listing UI."""
    if not worker_id or not work_date:
        return None
    return await _find_conflicting_entry(
        db,
        entity_type=entity_type,
        worker_id=worker_id,
        work_date=work_date,
        device_id=new_device_id,
        event_type=event_type,
    )


async def list_conflicts(db: AsyncSession) -> list[dict[str, Any]]:
    """Return the original conflict payload plus the competing immutable event."""
    result = await db.execute(
        select(SyncOutbox)
        .where(SyncOutbox.status.in_(["conflict", "resolved"]))
        .order_by(SyncOutbox.created_at.desc())
    )
    rows = list(result.scalars().all())
    items: list[dict[str, Any]] = []
    for row in rows:
        conflicting = await find_conflicting_entry(
            db,
            row.entity_type,
            row.payload.get("worker_id"),
            row.payload.get("work_date"),
            row.device_id,
            row.payload.get("event_type"),
        )
        items.append({
            "id": row.id,
            "device_id": row.device_id,
            "client_event_id": row.client_event_id,
            "entity_type": row.entity_type,
            "payload": row.payload,
            "status": row.status,
            "created_at": row.created_at,
            "resolved_by": row.resolved_by,
            "resolution": row.resolution,
            "resolution_notes": row.resolution_notes,
            "resolved_at": row.resolved_at,
            "conflicting_entry": {
                "seq": conflicting.seq,
                "id": conflicting.id,
                "device_id": conflicting.device_id,
                "payload": conflicting.payload,
                "created_at": conflicting.created_at.isoformat(),
            } if conflicting else None,
        })
    return items


async def resolve_conflict(
    db: AsyncSession,
    outbox_id: str,
    decision: str,
    resolution_notes: str,
    current_user: User,
) -> dict[str, Any]:
    """Resolve a conflict with an auditable decision; originals remain untouched."""
    result = await db.execute(select(SyncOutbox).where(SyncOutbox.id == outbox_id))
    outbox = result.scalar_one_or_none()
    if not outbox:
        raise ValueError("Conflict not found")
    if outbox.status != "conflict":
        raise ValueError(f"Conflict is already '{outbox.status}', cannot resolve again")
    if decision not in {"apply_new", "keep_existing"}:
        raise ValueError("decision must be 'apply_new' or 'keep_existing'")

    original = await find_conflicting_entry(
        db,
        outbox.entity_type,
        outbox.payload.get("worker_id"),
        outbox.payload.get("work_date"),
        outbox.device_id,
        outbox.payload.get("event_type"),
    )
    resolution_entry = await trust_ledger.append_ledger_entry(
        db=db,
        entity_type=outbox.entity_type,
        entity_id=outbox.payload.get("id", outbox.client_event_id),
        event_type="conflict_resolution",
        payload={
            "decision": decision,
            "resolution_notes": resolution_notes,
            "resolved_outbox_id": outbox.id,
            "resolved_client_event_id": outbox.client_event_id,
            "original_entry_id": original.id if original else None,
            "original_entry_seq": original.seq if original else None,
        },
        signed_by=current_user.id,
        device_id=outbox.device_id,
    )

    applied_entry: Optional[LedgerEntry] = None
    if decision == "apply_new":
        # Replay through the typed dispatcher. The stored normalized payload
        # has already been validated; current admin authorization remains
        # required and is recorded as the approving actor.
        event_payload = dict(outbox.payload)
        event_payload.pop("original_event_at", None)
        event_payload.pop("client_submitted_at", None)
        _, event, worker, original_at, submitted_at = await _normalize_event(
            db,
            entity_type=outbox.entity_type,
            payload=event_payload,
            client_event_id=outbox.client_event_id,
            device_id=outbox.device_id,
            original_event_at=_to_datetime(outbox.payload.get("original_event_at")),
            client_submitted_at=_to_datetime(outbox.payload.get("client_submitted_at")),
        )
        _authorise_worklog(current_user, worker, outbox.entity_type, event.event_type if outbox.entity_type == "attendance" else None)
        applied_entry = await _apply_typed_event(
            db,
            entity_type=outbox.entity_type,
            event=event,
            ledger_payload=outbox.payload,
            current_user=current_user,
            device_id=outbox.device_id,
            client_event_id=outbox.client_event_id,
            client_signature=None,
        )
        outbox.server_entry_id = applied_entry.id

    outbox.status = "resolved"
    outbox.resolved_by = current_user.id
    outbox.resolution = decision
    outbox.resolution_notes = resolution_notes
    outbox.resolved_at = datetime.utcnow()
    await db.flush()
    return {
        "outbox_id": outbox.id,
        "decision": decision,
        "resolution_ledger_entry_id": resolution_entry.id,
        "applied_ledger_entry_id": applied_entry.id if applied_entry else None,
    }
