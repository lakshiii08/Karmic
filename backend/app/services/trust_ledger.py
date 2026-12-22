"""TrustLedger hash-chain, signing, and integrity verification.

A ledger hash chain makes unauthorized changes detectable; it does not make a
database impossible to tamper with. Detecting tail truncation additionally
requires an externally retained signed checkpoint, which this module reports
as a limitation when one is not configured.
"""
from datetime import date, datetime
from decimal import Decimal
import hashlib
import json
from typing import Any, Dict, Optional

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.ledger import LedgerEntry

GENESIS_HASH = "0" * 64
HASH_VERSION = 2
# Postgres advisory lock key. It serializes chain append operations within a
# transaction without locking unrelated application rows.
_CHAIN_ADVISORY_LOCK = 8_027_231

_server_private_key: Optional[ed25519.Ed25519PrivateKey] = None


def init_server_key() -> None:
    """Load the configured Ed25519 signing key, or generate a dev-only key."""
    global _server_private_key
    if settings.SERVER_ED25519_PRIVATE_KEY:
        try:
            key_bytes = bytes.fromhex(settings.SERVER_ED25519_PRIVATE_KEY)
            _server_private_key = ed25519.Ed25519PrivateKey.from_private_bytes(key_bytes)
            return
        except ValueError as exc:
            raise RuntimeError("SERVER_ED25519_PRIVATE_KEY must be a valid Ed25519 raw private-key hex value") from exc

    if settings.ENVIRONMENT.lower() not in {"development", "test", "testing"}:
        raise RuntimeError("SERVER_ED25519_PRIVATE_KEY is required outside development/test")
    _server_private_key = ed25519.Ed25519PrivateKey.generate()


def get_server_private_key() -> ed25519.Ed25519PrivateKey:
    global _server_private_key
    if _server_private_key is None:
        init_server_key()
    return _server_private_key


def get_server_public_key_hex() -> str:
    """Return the public half of the currently configured server signing key."""
    public_key = get_server_private_key().public_key()
    return public_key.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    ).hex()


def _json_default(value: Any) -> str:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, bytes):
        return value.hex()
    raise TypeError(f"Value of type {type(value).__name__} is not canonical JSON serializable")


def canonical_json(obj: Dict[str, Any]) -> str:
    """Serialize JSON deterministically for hashing and signing."""
    return json.dumps(
        obj,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
        default=_json_default,
    )


def build_event_envelope(
    *,
    seq: int,
    entity_type: str,
    entity_id: str,
    event_type: str,
    payload: Dict[str, Any],
    signed_by: str,
    device_id: Optional[str],
    client_event_id: Optional[str],
    client_signature: Optional[str],
    created_at: datetime,
) -> Dict[str, Any]:
    """Return every immutable event field covered by a version-2 hash."""
    return {
        "hash_version": HASH_VERSION,
        "seq": seq,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "event_type": event_type,
        "payload": payload,
        "signed_by": signed_by,
        "device_id": device_id,
        "client_event_id": client_event_id,
        "client_signature": client_signature,
        "created_at": created_at,
    }


def compute_hash(
    payload: Dict[str, Any],
    prev_hash: str,
    seq: int,
    *,
    envelope: Optional[Dict[str, Any]] = None,
) -> str:
    """Compute a SHA-256 chain hash.

    New entries pass a complete `envelope`, which covers all immutable event
    metadata plus payload. The legacy three-argument behaviour remains only so
    pre-v2 ledger rows can still be verified during a gradual migration.
    """
    if envelope is None:
        # Legacy v1 formula: SHA256(canonical_json(payload) || prev_hash || seq)
        material = f"{canonical_json(payload)}{prev_hash}{seq}"
    else:
        # v2 formula: SHA256(previous_hash || canonical_event_data)
        material = f"{prev_hash}{canonical_json(envelope)}"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def compute_client_event_hash(
    *,
    client_event_id: str,
    entity_type: str,
    payload: Dict[str, Any],
    device_id: str,
    original_event_at: Optional[datetime],
    client_submitted_at: Optional[datetime],
) -> str:
    """Stable digest a device may sign before a server sequence exists."""
    event = {
        "client_event_id": client_event_id,
        "entity_type": entity_type,
        "payload": payload,
        "device_id": device_id,
        "original_event_at": original_event_at,
        "client_submitted_at": client_submitted_at,
    }
    return hashlib.sha256(canonical_json(event).encode("utf-8")).hexdigest()


def sign_hash(hash_value: str, private_key: Optional[ed25519.Ed25519PrivateKey] = None) -> str:
    private_key = private_key or get_server_private_key()
    return private_key.sign(hash_value.encode("utf-8")).hex()


def verify_signature(hash_value: str, signature: str, public_key_hex: str) -> bool:
    """Verify a hex-encoded Ed25519 signature over a hash string."""
    try:
        public_key = ed25519.Ed25519PublicKey.from_public_bytes(bytes.fromhex(public_key_hex))
        public_key.verify(bytes.fromhex(signature), hash_value.encode("utf-8"))
        return True
    except (ValueError, TypeError):
        return False
    except Exception:
        return False


async def _acquire_chain_lock(db: AsyncSession) -> None:
    """Serialize chain appends when the configured dialect supports it."""
    bind = db.get_bind()
    if bind.dialect.name == "postgresql":
        await db.execute(text(f"SELECT pg_advisory_xact_lock({_CHAIN_ADVISORY_LOCK})"))


async def get_last_ledger_entry(db: AsyncSession) -> Optional[LedgerEntry]:
    result = await db.execute(select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(1))
    return result.scalar_one_or_none()


async def append_ledger_entry(
    db: AsyncSession,
    entity_type: str,
    entity_id: str,
    event_type: str,
    payload: Dict[str, Any],
    signed_by: str,
    device_id: Optional[str] = None,
    client_event_id: Optional[str] = None,
    client_signature: Optional[str] = None,
) -> LedgerEntry:
    """Append a signed, hash-linked immutable event in the current transaction."""
    await _acquire_chain_lock(db)
    previous = await get_last_ledger_entry(db)
    prev_hash = previous.this_hash if previous else GENESIS_HASH
    next_seq = (previous.seq + 1) if previous else 1
    created_at = datetime.utcnow()
    envelope = build_event_envelope(
        seq=next_seq,
        entity_type=entity_type,
        entity_id=entity_id,
        event_type=event_type,
        payload=payload,
        signed_by=signed_by,
        device_id=device_id,
        client_event_id=client_event_id,
        client_signature=client_signature,
        created_at=created_at,
    )
    this_hash = compute_hash(payload, prev_hash, next_seq, envelope=envelope)

    entry = LedgerEntry(
        seq=next_seq,
        entity_type=entity_type,
        entity_id=entity_id,
        event_type=event_type,
        payload=payload,
        prev_hash=prev_hash,
        this_hash=this_hash,
        server_signature=sign_hash(this_hash),
        client_signature=client_signature,
        signed_by=signed_by,
        device_id=device_id,
        client_event_id=client_event_id,
        created_at=created_at,
    )
    db.add(entry)
    await db.flush()
    await db.refresh(entry)
    return entry


def _entry_envelope(entry: LedgerEntry) -> Dict[str, Any]:
    return build_event_envelope(
        seq=entry.seq,
        entity_type=entry.entity_type,
        entity_id=entry.entity_id,
        event_type=entry.event_type,
        payload=entry.payload,
        signed_by=entry.signed_by,
        device_id=entry.device_id,
        client_event_id=entry.client_event_id,
        client_signature=entry.client_signature,
        created_at=entry.created_at,
    )


def _verification_failure(total: int, entry: Optional[LedgerEntry], message: str) -> Dict[str, Any]:
    return {
        "is_valid": False,
        "verified": False,
        "total_entries": total,
        "total_events": total,
        "invalid_events": 1,
        "first_mismatch_seq": entry.seq if entry else None,
        "first_invalid_event": entry.id if entry else None,
        "error_message": message,
        "message": "Ledger integrity verification failed",
        "head_hash": None,
        "checkpoint_warning": "No external checkpoint is configured; tail truncation cannot be independently detected.",
    }


async def verify_ledger(db: AsyncSession) -> Dict[str, Any]:
    """Recalculate hashes, links, sequence order, and server signatures."""
    result = await db.execute(select(LedgerEntry).order_by(LedgerEntry.seq))
    entries = list(result.scalars().all())
    public_key = get_server_public_key_hex()

    if not entries:
        return {
            "is_valid": True,
            "verified": True,
            "total_entries": 0,
            "total_events": 0,
            "invalid_events": 0,
            "first_mismatch_seq": None,
            "first_invalid_event": None,
            "error_message": None,
            "message": "Ledger integrity verified",
            "head_hash": GENESIS_HASH,
            "checkpoint_warning": "No external checkpoint is configured; tail truncation cannot be independently detected.",
        }

    previous_hash = GENESIS_HASH
    expected_seq = 1
    for entry in entries:
        if entry.seq != expected_seq:
            return _verification_failure(
                len(entries), entry, f"Sequence gap or reorder at seq {entry.seq}; expected {expected_seq}"
            )
        if entry.prev_hash != previous_hash:
            return _verification_failure(len(entries), entry, f"Previous hash mismatch at seq {entry.seq}")

        v2_expected = compute_hash(entry.payload, previous_hash, entry.seq, envelope=_entry_envelope(entry))
        legacy_expected = compute_hash(entry.payload, previous_hash, entry.seq)
        if entry.this_hash == v2_expected:
            pass
        elif entry.this_hash == legacy_expected:
            # Existing pre-v2 rows remain verifiable. New appends always use
            # v2 and therefore cover all immutable event metadata.
            pass
        else:
            return _verification_failure(len(entries), entry, f"Hash mismatch at seq {entry.seq}")

        if not verify_signature(entry.this_hash, entry.server_signature, public_key):
            return _verification_failure(len(entries), entry, f"Invalid server signature at seq {entry.seq}")

        previous_hash = entry.this_hash
        expected_seq += 1

    return {
        "is_valid": True,
        "verified": True,
        "total_entries": len(entries),
        "total_events": len(entries),
        "invalid_events": 0,
        "first_mismatch_seq": None,
        "first_invalid_event": None,
        "error_message": None,
        "message": "Ledger integrity verified",
        "head_hash": previous_hash,
        "checkpoint_warning": "No external checkpoint is configured; tail truncation cannot be independently detected.",
    }
