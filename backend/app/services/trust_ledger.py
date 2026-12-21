"""
Trust Ledger Service - Hash chaining and digital signatures.

Implements append-only immutable ledger with:
- SHA-256 hash chaining
- Ed25519 digital signatures
- Tamper detection via chain verification
"""
import json
import hashlib
from typing import Optional, Dict, Any
from cryptography.hazmat.primitives.asymmetric import ed25519
from cryptography.hazmat.primitives import serialization
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.ledger import LedgerEntry
from app.core.config import settings


# Server signing key (loaded once at startup)
_server_private_key: Optional[ed25519.Ed25519PrivateKey] = None


def init_server_key():
    """Initialize server Ed25519 signing key."""
    global _server_private_key
    if settings.SERVER_ED25519_PRIVATE_KEY:
        try:
            key_bytes = bytes.fromhex(settings.SERVER_ED25519_PRIVATE_KEY)
            _server_private_key = ed25519.Ed25519PrivateKey.from_private_bytes(key_bytes)
        except Exception:
            # Generate new key if invalid
            _server_private_key = ed25519.Ed25519PrivateKey.generate()
    else:
        # Generate new key if not configured
        _server_private_key = ed25519.Ed25519PrivateKey.generate()


def get_server_private_key() -> ed25519.Ed25519PrivateKey:
    """Get server private key, initializing if needed."""
    global _server_private_key
    if _server_private_key is None:
        init_server_key()
    return _server_private_key


def canonical_json(obj: Dict[str, Any]) -> str:
    """
    Convert object to canonical JSON string for consistent hashing.
    
    Args:
        obj: Dictionary to serialize
        
    Returns:
        Canonical JSON string
    """
    return json.dumps(obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False)


def compute_hash(payload: Dict[str, Any], prev_hash: str, seq: int) -> str:
    """
    Compute SHA-256 hash for a ledger entry.
    
    Hash chain formula: SHA-256(canonical_json(payload) || prev_hash || seq)
    
    Args:
        payload: Entry payload
        prev_hash: Previous entry's hash
        seq: Sequence number
        
    Returns:
        Hex-encoded SHA-256 hash
    """
    payload_str = canonical_json(payload)
    combined = f"{payload_str}{prev_hash}{seq}"
    hash_obj = hashlib.sha256(combined.encode('utf-8'))
    return hash_obj.hexdigest()


def sign_hash(hash_value: str, private_key: Optional[ed25519.Ed25519PrivateKey] = None) -> str:
    """
    Sign a hash value with Ed25519 private key.
    
    Args:
        hash_value: Hash value to sign
        private_key: Optional private key (uses server key if None)
        
    Returns:
        Hex-encoded signature
    """
    if private_key is None:
        private_key = get_server_private_key()
    
    signature = private_key.sign(hash_value.encode('utf-8'))
    return signature.hex()


def verify_signature(hash_value: str, signature: str, public_key_hex: str) -> bool:
    """
    Verify an Ed25519 signature.
    
    Args:
        hash_value: Original hash value
        signature: Hex-encoded signature
        public_key_hex: Hex-encoded public key
        
    Returns:
        True if signature is valid
    """
    try:
        public_key_bytes = bytes.fromhex(public_key_hex)
        public_key = ed25519.Ed25519PublicKey.from_public_bytes(public_key_bytes)
        signature_bytes = bytes.fromhex(signature)
        public_key.verify(signature_bytes, hash_value.encode('utf-8'))
        return True
    except Exception:
        return False


async def get_last_ledger_entry(db: AsyncSession) -> Optional[LedgerEntry]:
    """Get the most recent ledger entry."""
    stmt = select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(1)
    result = await db.execute(stmt)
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
    client_signature: Optional[str] = None
) -> LedgerEntry:
    """
    Append a new entry to the ledger with hash chaining and signing.
    
    Args:
        db: Database session
        entity_type: Type of entity (e.g., 'attendance', 'advance')
        entity_id: Entity ID
        event_type: Event type (e.g., 'created', 'approved')
        payload: Event payload data
        signed_by: User ID who performed the action
        device_id: Optional device ID
        client_event_id: Optional client event ID for idempotency
        client_signature: Optional client-side signature
        
    Returns:
        Created ledger entry
    """
    # Get previous entry for hash chaining
    prev_entry = await get_last_ledger_entry(db)
    prev_hash = prev_entry.this_hash if prev_entry else "0" * 64
    next_seq = (prev_entry.seq + 1) if prev_entry else 1
    
    # Compute hash
    this_hash = compute_hash(payload, prev_hash, next_seq)
    
    # Sign with server key
    server_signature = sign_hash(this_hash)
    
    # Create ledger entry
    entry = LedgerEntry(
        entity_type=entity_type,
        entity_id=entity_id,
        event_type=event_type,
        payload=payload,
        prev_hash=prev_hash,
        this_hash=this_hash,
        server_signature=server_signature,
        client_signature=client_signature,
        signed_by=signed_by,
        device_id=device_id,
        client_event_id=client_event_id
    )
    
    db.add(entry)
    await db.flush()
    await db.refresh(entry)
    return entry


async def verify_ledger(db: AsyncSession) -> Dict[str, Any]:
    """
    Verify the integrity of the entire ledger hash chain.
    
    Returns:
        Dictionary with verification results:
        - is_valid: bool
        - total_entries: int
        - first_mismatch_seq: Optional[int]
        - error_message: Optional[str]
    """
    stmt = select(LedgerEntry).order_by(LedgerEntry.seq)
    result = await db.execute(stmt)
    entries = list(result.scalars().all())
    
    if not entries:
        return {
            "is_valid": True,
            "total_entries": 0,
            "first_mismatch_seq": None,
            "error_message": None
        }
    
    prev_hash = "0" * 64
    
    for entry in entries:
        # Recompute hash
        expected_hash = compute_hash(entry.payload, prev_hash, entry.seq)
        
        # Check if hash matches
        if expected_hash != entry.this_hash:
            return {
                "is_valid": False,
                "total_entries": len(entries),
                "first_mismatch_seq": entry.seq,
                "error_message": f"Hash mismatch at seq {entry.seq}: expected {expected_hash}, got {entry.this_hash}"
            }
        
        # Check if prev_hash matches
        if entry.prev_hash != prev_hash:
            return {
                "is_valid": False,
                "total_entries": len(entries),
                "first_mismatch_seq": entry.seq,
                "error_message": f"Previous hash mismatch at seq {entry.seq}"
            }
        
        prev_hash = entry.this_hash
    
    return {
        "is_valid": True,
        "total_entries": len(entries),
        "first_mismatch_seq": None,
        "error_message": None
    }
