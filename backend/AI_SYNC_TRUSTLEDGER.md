# KARMIC AI, SyncBridge, and TrustLedger

This document covers the backend-only implementation for AI-assisted work-log drafting, offline synchronization, and tamper-evident audit verification.

## Database architecture

KARMIC's checked-in specifications and backend use **PostgreSQL through async SQLAlchemy and psycopg**. There is no MongoDB client, MongoDB URI, or MongoDB model layer in this repository. These features therefore reuse the existing SQLAlchemy session and these existing tables:

- `attendance_events`, `piece_rate_entries`, `overtime_entries`: validated work records.
- `devices`: authenticated sync device ownership and last-sync timestamp.
- `sync_outbox`: unique `client_event_id`, persisted sync result, conflict state, and resolution metadata.
- `ledger_entries`: append-only application audit chain.

No second database connection or independent application is created. AI descriptions are not persisted or logged by the extraction endpoint, reducing unnecessary sensitive-data retention.

## AI architecture

AI code is isolated in `app/ai/`:

- `ollama_client.py`: optional local Ollama HTTP client with configured timeout.
- `validation.py`: recognized categories/units and deterministic source validation.
- `worklog_extraction.py`: offline/rule-based extraction plus optional, strictly validated Ollama suggestions.
- `wage_explanations.py`: explanations of values already computed by the Wage Engine.

`app/services/ai_assist.py` remains a compatibility facade for existing imports.

### Work-log extraction

`POST /api/v1/assist/worklog-extraction` requires normal bearer authentication.

Request:

```json
{
  "text": "Today I completed 35 bricks of wall construction.",
  "language": "en"
}
```

Response:

```json
{
  "status": "complete",
  "source": "rule_based",
  "work_category": "Masonry",
  "description": "35 bricks of wall construction",
  "quantity": "35",
  "unit": "bricks",
  "missing_fields": [],
  "ambiguities": [],
  "clarification_question": null,
  "requires_manual_review": true,
  "auto_submit_allowed": false
}
```

Safety rules:

- Bare or negative numbers are not interpreted as valid quantities.
- Quantity must be positive and paired with an explicitly recognized unit.
- Unknown category/unit and multiple quantities require clarification.
- Wage rates are absent from the extraction schema and prompt.
- LLM output is untrusted. Quantity, unit, and category are accepted only when the source text independently supports the same value.
- The endpoint never writes, submits, approves, rejects, or prices work.
- If Ollama is stopped, the rule-based path still returns a predictable draft or clarification response.

The existing `POST /api/v1/assist/chat` endpoint remains available for wage explanations and uses a deterministic template when Ollama is unavailable.

## SyncBridge

### Endpoints

- `POST /api/v1/sync/push`: process 1–100 offline events from one registered device.
- `GET /api/v1/sync/status/{client_event_id}`: read the persisted result for one event.
- `GET /api/v1/sync/pull?since_seq=N`: pull authorized ledger events after a sequence cursor.
- `GET /api/v1/sync/conflicts`: admin conflict queue.
- `POST /api/v1/sync/conflicts/{id}/resolve`: admin decision (`keep_existing` or `apply_new`).

### Push contract

`device_id` and `client_event_id` are UUIDs. Supported entity types are explicitly allowlisted:

- `attendance`
- `piece_rate`
- `overtime`

Each event may include:

- `original_event_at`: occurrence time reported by the device.
- `client_submitted_at`: time the device placed/sent the queued event.
- `client_signature`: optional Ed25519 signature.
- `payload`: entity-specific data validated through the existing work-log Pydantic schemas.

The backend records its own `server_received_at`; it does not replace that with a device timestamp. Device timestamps more than 24 hours ahead of the server clock are rejected as implausible. Historical timestamps remain accepted for offline use.

### Processing workflow

1. Authenticate the JWT.
2. Verify that `device_id` exists and belongs to that user.
3. Serialize same-ID deliveries and check `sync_outbox`/TrustLedger for an existing result.
4. Normalize supported camelCase aliases, then validate the corresponding existing work-log schema.
5. Verify worker, role, site, device, and optional Ed25519 signature.
6. Detect attendance-status conflicts. A different status for the same worker/date is a conflict even on the same device; approved data is never silently overwritten. Multiple piece-rate/overtime entries on one date remain valid.
7. In one database transaction/savepoint, create the typed work record, append its business ledger event, append `SYNC_COMPLETED`, and persist the idempotency result.
8. Return `applied`, `duplicate`, `conflict`, or `rejected` with authoritative timestamps and IDs.

Retries with the same `client_event_id` return the existing server ledger ID and do not create another work record, business event, or `SYNC_COMPLETED` event.

### Authorization

- Admins may submit authorized work-log events across sites.
- Supervisors are restricted to active workers at their own site.
- Workers may synchronize only their own attendance acknowledgement (`ack`), not supervisor attendance, piece-rate, or overtime writes.
- Pull results are role-scoped.
- Device fingerprints cannot be silently reassigned to another account.

## TrustLedger

TrustLedger uses one global server-ordered chain. `seq` is a contiguous server-assigned ordering mechanism; append operations use a PostgreSQL advisory transaction lock.

### Genesis and canonicalization

```text
GENESIS_HASH = 64 zero characters
Current Hash = SHA256(Previous Hash + Canonical Event Data)
```

Canonical JSON uses:

- sorted keys;
- compact separators;
- UTF-8/Unicode preservation;
- no NaN/Infinity;
- ISO date/datetime values;
- decimal strings.

Version-2 event data covers sequence, entity type/id, event type, payload, actor, device ID, client event ID, client signature, and event timestamp. Existing legacy rows remain verifiable through the legacy payload/previous-hash/sequence formula.

Each current hash is signed with the configured server Ed25519 private key. Production-like environments refuse to start without a configured key; an ephemeral key is allowed only in development/test.

### Automatic events

Successful operations record events such as:

- `WORK_LOG_SUBMITTED`
- `WORK_LOG_ACKNOWLEDGED`
- `WORK_LOG_APPROVED`
- `WAGE_CALCULATED`
- `SYNC_COMPLETED`
- `conflict_resolution`

An unchanged wage statement does not create a duplicate `WAGE_CALCULATED` event. Sync retries do not create duplicate work-log or sync events. Unauthorized and rejected requests create no misleading success event.

There is no supervisor-rejection operation in the existing core work-log API, so this module does not invent a duplicate rejection workflow. When the core backend adds that authorized operation, it should call `trust_ledger.append_ledger_entry(..., event_type="WORK_LOG_REJECTED", ...)` in the same transaction.

### Verification

`GET /api/v1/ledger/verify` is admin-only and actually:

1. Reads rows ordered by `seq`.
2. Requires the chain to start at sequence 1 and remain contiguous.
3. Verifies every previous-hash reference.
4. Recalculates every hash.
5. Verifies every server Ed25519 signature.
6. Stops at and reports the first invalid event.
7. Returns the current head hash.

Example success:

```json
{
  "verified": true,
  "is_valid": true,
  "total_events": 120,
  "total_entries": 120,
  "invalid_events": 0,
  "message": "Ledger integrity verified",
  "first_invalid_event": null,
  "head_hash": "..."
}
```

Application ORM update/delete operations are blocked. Deployment should additionally grant the application database role only the required append/read permissions on `ledger_entries`.

A hash chain detects modified payloads/metadata, broken links, middle deletion, and changed ordering. It cannot independently prove that a valid tail was not removed unless a signed head checkpoint is retained outside the mutable database. The API returns this limitation in `checkpoint_warning`; it does not overstate what hashing guarantees.

## Environment variables

Required application values remain documented in `.env.example`. AI-specific values:

```env
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:1.5b
OLLAMA_TIMEOUT=10
```

TrustLedger requires a stable raw Ed25519 private key in hex outside development/test:

```env
SERVER_ED25519_PRIVATE_KEY=<64-hex-character-raw-private-key>
```

## Running

From `backend/` in PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Optional local AI:

```powershell
ollama pull qwen2.5:1.5b
ollama serve
```

KARMIC still works when Ollama is not installed or not running.

Tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

API documentation is available at `http://localhost:8000/docs` while the backend is running.
