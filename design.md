# KARMIC — System Design

Companion to `requirements.md`. Read that first for *what*; this is *how* and *why*.

## 1. Architecture Overview

Three tiers, with the browser PWA as the only tier that *must* work with zero connectivity.

```mermaid
flowchart TB
    subgraph Device["Worker / Supervisor device — Browser PWA"]
        UI["React + TS + Tailwind"]
        SW["Service Worker (Workbox)"]
        IDB[("IndexedDB\nOutbox + cached views")]
        UI --> IDB
        SW -. caches app shell .-> UI
    end

    subgraph Central["Central server"]
        API["FastAPI backend"]
        PG[("PostgreSQL")]
        OLLAMA["Ollama + Qwen\n(local AI, optional)"]
        API --> PG
        API -. HTTP localhost, optional .-> OLLAMA
    end

    subgraph Stretch["Phase 5+ stretch: worksite relay (optional)"]
        LOCALAPI["FastAPI on SQLite\n(same codebase, local DB)"]
    end

    Device <-- "SyncBridge push/pull\nwhen internet available" --> API
    Device <-. "LAN sync, no internet,\nmulti-device at one site" .-> LOCALAPI
    LOCALAPI -. "batch upload once\ninternet returns" .-> API
```

**Why this shape:**
- A PWA with IndexedDB already gives *one device* full offline capability — this is the guaranteed
  MVP and covers the most common case (a supervisor with one phone/tablet at a site).
- The "worksite relay" (same FastAPI code, pointed at SQLite instead of Postgres via one env var) only
  matters when *multiple devices at the same offline site* need a shared, consistent view (e.g. two
  supervisors, or a supervisor + worker kiosk, both offline at once). That's a real but secondary
  problem — I'm flagging it as a stretch phase rather than building it first, so we don't pay its
  complexity cost before the core product works. SQLAlchemy models are DB-agnostic, so this comes
  almost for free later: same code, different `DATABASE_URL`.
- Ollama is called by the **backend**, not the browser. A browser can't run Ollama. This means Karmic
  Assist only gets "offline AI" on whichever machine is running the FastAPI server + Ollama (the
  worksite relay machine, or a self-hosted central server). I'm flagging this clearly so expectations
  are right: "offline AI" = no cloud dependency, not "AI works inside a browser with no backend at all."
  If backend is unreachable, the whole app is in client-only offline mode anyway and Assist falls back
  to templates (§7).

## 2. Why this stack (and two deviations I recommend)

| Layer | Choice | Reasoning |
|---|---|---|
| Backend | FastAPI + Python 3.12 | Async, Pydantic validation at the trust boundary, great for a small team under time pressure |
| ORM/migrations | SQLAlchemy 2.0 + Alembic | One model layer, two databases (Postgres prod, SQLite dev/relay) — critical for the "optional SQLite" requirement |
| Frontend | React + TypeScript + Tailwind | As requested; TypeScript matters a lot here because wage math types (Decimal-like) must not be silently widened to `number` and lose precision |
| Central DB | PostgreSQL | As requested — strong constraints, good concurrent-write story for multi-site sync |
| Offline storage | IndexedDB | As requested, via **Dexie.js** — *recommended addition*: Dexie is a thin wrapper over the same IndexedDB, not a replacement. Raw IndexedDB's callback API is a common source of subtle offline bugs; Dexie gives promises + schema versioning for ~15KB, which matters when the whole point of this app is "don't lose data." |
| Local storage (backend) | SQLite | As requested, used for dev machines and the optional worksite relay, via the same SQLAlchemy models |
| AI | Ollama + Qwen (small, e.g. `qwen2.5:1.5b`) | Offline-capable, small enough for a laptop; strictly advisory (§7) |
| Crypto | `cryptography` (Python) — SHA-256 for chaining, Ed25519 for signatures | Mature, audited, already in your preferred stack |
| PWA | Vite PWA plugin + Workbox | *Recommended addition*: hand-rolled service workers are a frequent source of "works on my machine" offline bugs; Workbox is the standard, well-tested layer for cache strategies and background sync |
| Frontend server-state | **TanStack Query** (recommended addition) | Cleanly separates "server cache" from "offline outbox" (Dexie) concerns, instead of hand-rolling both in one store |
| Testing | Pytest (backend), Vitest + RTL (frontend, recommended addition) | Matches your stack; frontend unit tests added since the sync/outbox logic is genuinely tricky and worth covering |

Nothing here replaces a technology you named — SQLite, IndexedDB, Ollama/Qwen, and Postgres are all used
exactly as requested. Dexie and Workbox sit *on top of* IndexedDB and Service Workers respectively, and
TanStack Query/Vitest are additive within the React/TS choice you already made.

## 3. Core architectural decision: event sourcing for money and time

This is the single most important design decision, so I want to explain it plainly.

**The problem it solves:** requirement 4.3/4.4 say we can never silently overwrite a record, and must
detect tampering and conflicts. If tables store "current state" that gets UPDATEd in place (e.g. a
`days_present` counter), there is no way to prove nothing was altered, and no way to represent "two
people said different things about the same day" at the same time.

**The design:** every fact (attendance marked, piece-rate logged, advance given, deduction applied,
payment made, policy changed, dispute raised, conflict resolved) is written once as an **event** into
`ledger_entries` and never changed again. "Current state" (a worker's balance, a wage statement) is a
**projection**: a deterministic function that replays/aggregates the relevant events. We keep normal
relational tables too (`attendance_events`, `advances`, …) as fast, queryable *copies* of the same facts
for day-to-day app queries — but they are also insert-only at the database-permission level. The ledger
is the source of truth for audit; the typed tables are the source of truth for "what query do I run to
render this screen."

**Trade-off, honestly stated:** this is more code up front than a simple CRUD app with UPDATE
statements. I'm recommending it anyway because the entire premise of KARMIC is "prevent record
manipulation" — a mutable table can't deliver that promise no matter how good the UI is. Keeping the
typed tables insert-only alongside the ledger (rather than computing every screen by replaying the full
ledger) keeps query performance and code simplicity reasonable for a hackathon timeline.

## 4. Database schema

All tables use UUID primary keys (safe to generate client-side while offline, avoids collision on sync).
Money fields are `NUMERIC(12,2)` (fixed-point), never float.

```mermaid
erDiagram
    SITES ||--o{ USERS : "employs at"
    SITES ||--o{ WAGE_POLICIES : "has"
    USERS ||--o{ DEVICES : "owns"
    USERS ||--o{ ATTENDANCE_EVENTS : "worker_id"
    USERS ||--o{ PIECE_RATE_ENTRIES : "worker_id"
    USERS ||--o{ OVERTIME_ENTRIES : "worker_id"
    USERS ||--o{ ADVANCES : "worker_id"
    USERS ||--o{ DEDUCTIONS : "worker_id"
    USERS ||--o{ PAYMENTS : "worker_id"
    USERS ||--o{ WAGE_STATEMENTS : "worker_id"
    USERS ||--o{ DISPUTES : "raised_by"
    USERS ||--o{ LEDGER_ENTRIES : "signed_by"
    ADVANCES ||--o{ DEDUCTIONS : "recovers against"
    DEVICES ||--o{ SYNC_OUTBOX : "queues on"
    SYNC_OUTBOX ||--o| LEDGER_ENTRIES : "applied as"
    LEDGER_ENTRIES ||--o{ DISPUTES : "disputed by"

    SITES {
        uuid id PK
        string name
        string location
        uuid supervisor_id FK
    }
    USERS {
        uuid id PK
        string name
        string phone UK
        string role "worker | supervisor | admin"
        string password_hash
        string pin_hash
        string public_key "nullable, Ed25519"
        uuid site_id FK
        bool active
        datetime created_at
    }
    DEVICES {
        uuid id PK
        uuid user_id FK
        string fingerprint
        datetime last_synced_at
        datetime registered_at
    }
    WAGE_POLICIES {
        uuid id PK
        uuid site_id FK
        string wage_type "daily | hourly | piece_rate"
        numeric base_rate
        numeric overtime_multiplier
        date effective_from
        date effective_to "nullable"
        uuid created_by FK
    }
    ATTENDANCE_EVENTS {
        uuid id PK
        uuid worker_id FK
        uuid site_id FK
        uuid recorded_by FK
        uuid device_id FK
        uuid client_event_id UK "idempotency key"
        string event_type "check_in | check_out | absent | leave | ack"
        datetime device_timestamp
        datetime server_received_at
    }
    PIECE_RATE_ENTRIES {
        uuid id PK
        uuid worker_id FK
        uuid recorded_by FK
        uuid client_event_id UK
        string task_type
        numeric quantity
        numeric rate_snapshot
        date work_date
        uuid verified_by FK "nullable"
    }
    OVERTIME_ENTRIES {
        uuid id PK
        uuid worker_id FK
        uuid client_event_id UK
        numeric hours
        date work_date
        uuid approved_by FK "nullable until approved"
    }
    ADVANCES {
        uuid id PK
        uuid worker_id FK
        uuid approved_by FK
        uuid client_event_id UK
        numeric amount
        string reason
        date given_on
    }
    DEDUCTIONS {
        uuid id PK
        uuid worker_id FK
        uuid linked_advance_id FK "nullable"
        uuid client_event_id UK
        numeric amount
        string reason
        date applied_on
    }
    PAYMENTS {
        uuid id PK
        uuid worker_id FK
        uuid client_event_id UK
        numeric amount
        date period_start
        date period_end
        string method
        string status
        datetime paid_at
    }
    WAGE_STATEMENTS {
        uuid id PK
        uuid worker_id FK
        date period_start
        date period_end
        numeric gross
        numeric overtime_pay
        numeric piece_rate_pay
        numeric advances_recovered
        numeric deductions_total
        numeric net
        datetime generated_at
        string policy_snapshot_ref
    }
    DISPUTES {
        uuid id PK
        uuid worker_id FK
        uuid related_entry_id FK "ledger_entries.id"
        string description
        string status "open | reviewing | resolved"
        uuid resolved_by FK "nullable"
        string resolution_notes "nullable"
        datetime raised_at
        datetime resolved_at "nullable"
    }
    SYNC_OUTBOX {
        uuid id PK
        uuid device_id FK
        uuid client_event_id UK
        string entity_type
        json payload
        string status "pending | applied | conflict | rejected"
        uuid server_entry_id FK "nullable"
        datetime created_at
    }
    LEDGER_ENTRIES {
        bigint seq PK "monotonic, server-assigned"
        uuid id UK
        string entity_type
        uuid entity_id
        string event_type
        json payload
        string prev_hash
        string this_hash
        string server_signature
        string client_signature "nullable"
        uuid signed_by FK
        uuid device_id FK "nullable"
        uuid client_event_id "nullable, idempotency key"
        datetime created_at
    }
```

Notes on specific choices:
- `client_event_id` (a UUID generated on-device at creation time) is the idempotency key used by every
  insert-capable table and is what SyncBridge uses for duplicate detection (requirement 4.4.2).
- `LEDGER_ENTRIES.seq` is a server-assigned, strictly increasing integer — this is what makes the hash
  chain well-ordered even though rows arrive out of order from different offline devices. The chain is
  **global**, not per-worker, so tampering with *any* row breaks verification for everything after it;
  simpler to reason about and verify than N independent per-entity chains.
- `WAGE_STATEMENTS` and the typed tables are projections/caches for fast reads; `LEDGER_ENTRIES` is the
  audit source of truth. A nightly or on-demand job can recompute `WAGE_STATEMENTS` from the typed
  tables and diff against the ledger-derived replay as a self-check.
- Database-level enforcement: the app's Postgres role is granted `INSERT, SELECT` on `ledger_entries`
  and **not** `UPDATE`/`DELETE`. This makes "never silently overwrite" a database guarantee, not just an
  API convention that a bug could bypass.

## 5. Security & TrustLedger design

**Authentication:** JWT access token (short-lived, ~15 min) + refresh token (longer-lived, rotated on
use, revocable by jti). Workers/supervisors on shared site tablets log in with phone + PIN (hashed with
Argon2); admins use phone/email + stronger password + optionally TOTP 2FA.

**Authorization:** every route declares the roles allowed via a FastAPI dependency
(`require_role("admin")` etc.) checked server-side from the JWT claims — never trust a client-side
role check alone. Site-scoping is enforced too: a supervisor can only write attendance for workers at
their own `site_id`.

**Hash chaining (tamper detection):**
```
this_hash = SHA256( canonical_json(payload) || prev_hash || seq )
```
Verifying the whole ledger means re-deriving `this_hash` for every row in `seq` order and confirming it
matches what's stored, and that each row's `prev_hash` equals the previous row's `this_hash`. One
mismatch tells you the exact `seq` where something was altered or removed.

**Signatures — a pragmatic, two-tier approach:**
- **Tier 1 (always on):** the server signs every ledger row's hash with a server-held Ed25519 key
  (`server_signature`). This alone proves *the database wasn't edited outside the app* — anyone who
  goes around the application and edits a row in Postgres directly will break the chain, because the
  payload no longer matches the stored hash/signature.
- **Tier 2 (optional, stronger, per-user non-repudiation):** on first login, a device can generate an
  Ed25519 keypair in the browser (Web Crypto API), keep the private key in IndexedDB, and send the
  public key to the server once. From then on, actions like a worker's acknowledgement are signed
  client-side *before* being queued, even while offline — so the signature proves "this specific
  person's device said this," not just "the server received this."

  *Honest caveat:* informal workers sharing a tablet, or losing/resetting a device, will lose that
  private key. I'm treating Tier 2 as an enhancement for acknowledgements specifically (where
  non-repudiation matters most), not a hard requirement for every event — Tier 1 alone already satisfies
  requirement 4.3 (tamper detection). This is explained further in §9 (risks).

**Secrets:** DB credentials, JWT signing key, and the server's Ed25519 private key live in environment
variables (`.env`, loaded via `pydantic-settings`), never in source control or logs.

## 6. SyncBridge: offline queue, sync, conflict handling

**On-device outbox (IndexedDB via Dexie):** every create-action writes a row to a local `outbox` table
immediately (optimistic UI), tagged `pending`, with a client-generated `client_event_id`. A background
sync process (triggered by `online` event, periodic retry, and Background Sync API where supported)
POSTs batches to `/sync/push`.

**Server-side push handling (`POST /sync/push`):**
1. For each event in the batch, look up `client_event_id`.
2. Already applied → respond `duplicate`, no-op (idempotent retries are safe).
3. New and no semantic conflict → insert into the relevant typed table + append a `LEDGER_ENTRIES` row,
   mark `applied`, return the new `server_entry_id`.
4. New but conflicts with another event already recorded for the same (worker, date, event-kind) from a
   *different* device/author → **insert it anyway** (both versions are preserved in the ledger), mark
   both as `conflict`, and create a row in an admin-facing conflict queue. Nothing is dropped, nothing is
   guessed.

**Pull (`GET /sync/pull?since=<seq>`):** returns all ledger entries (and their projected typed rows)
with `seq > since`, scoped to what that user/role is allowed to see, so a device catches up after being
offline for a while.

**Conflict resolution UI (Admin):** shows both competing events side by side with who/when/device; the
admin's resolution is itself a new signed ledger event ("resolution: event A is authoritative because
…"), so the resolution is auditable too.

**Why not CRDTs / automatic merge?** For free-text or counters, CRDTs are a nice automatic-merge
technique. For "was this person present on this day" or "how much was this advance," an automatic merge
would mean the software silently decided a disputed fact — which directly violates requirement 4.4.3.
Human adjudication, kept fast via a clear queue, is the right trade-off for *this* domain even though
it's less "magic" than a CRDT.

## 7. AI integration design (Karmic Assist)

**Principle:** AI explains, deterministic code computes. The AI is never given the ability to produce a
number that reaches a wage statement or payment.

**Flow:**
1. User asks a question (Hindi or English) in the chat widget.
2. Backend gathers the *already-computed* facts relevant to the question (e.g. this worker's hours,
   overtime hours, rate, advance balance for the period) from the Wage Engine/typed tables.
3. Backend builds a prompt: fixed instructions ("You are explaining pay to a worker, use only the
   numbers given, do not invent numbers, answer in <detected language>") + those facts + the question,
   and calls local Ollama (`qwen2.5:1.5b` or similar small instruct model) over HTTP
   (`http://localhost:11434`).
4. Response is returned to the user, plus the raw numbers (so the UI can show both the structured
   figures and the plain-language explanation).

**Graceful degradation (requirement 4.5.3):** if the Ollama call times out or errors, the backend
returns a deterministic template response built from the same facts (e.g. "Your pay is ₹X: ₹Y base +
₹Z overtime (A hrs × 1.5×). ₹B was deducted toward your advance."), in the requested language, using
simple string templates maintained in both Hindi and English. The chat UI shows this with a small note
that "smart assistant is unavailable, showing a plain summary" — the feature never errors out or blocks
other screens.

**Language detection:** quick heuristic (Devanagari Unicode range present → Hindi) is enough for a
hackathon; this can be replaced by a toggle the user sets explicitly, which is simpler and more
reliable — I'd actually recommend the explicit toggle over auto-detection unless you want the extra
complexity.

## 8. Project folder structure

```
karmic/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI app factory, router registration
│   │   ├── core/
│   │   │   ├── config.py            # pydantic-settings (env vars, DATABASE_URL switch)
│   │   │   ├── security.py          # JWT, password/PIN hashing, role dependency
│   │   │   └── database.py          # SQLAlchemy engine/session (Postgres or SQLite)
│   │   ├── models/                  # SQLAlchemy ORM models (1 file per table group)
│   │   │   ├── user.py  site.py  attendance.py  wage.py  ledger.py  sync.py  dispute.py
│   │   ├── schemas/                 # Pydantic request/response schemas, mirrors models/
│   │   ├── api/v1/
│   │   │   ├── auth.py  worklog.py  wages.py  ledger.py  sync.py  assist.py  admin.py
│   │   ├── services/                # business logic, framework-agnostic & unit-testable
│   │   │   ├── wage_engine.py       # pure functions: compute gross/overtime/net etc.
│   │   │   ├── trust_ledger.py      # hash chaining, signing, verification
│   │   │   ├── sync_bridge.py       # push/pull/conflict logic
│   │   │   └── ai_assist.py         # Ollama client + template fallback
│   │   ├── crud/                    # thin DB access per entity
│   │   └── alembic/                 # migrations
│   ├── tests/                       # pytest, mirrors app/ structure
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── public/
│   │   └── manifest.json
│   ├── src/
│   │   ├── app/                     # router, providers (QueryClient, auth context)
│   │   ├── features/
│   │   │   ├── auth/  worklog/  wages/  ledger/  sync/  assist/
│   │   ├── components/              # shared UI primitives (buttons, cards, tables)
│   │   ├── lib/
│   │   │   ├── api.ts                # typed fetch client
│   │   │   ├── db.ts                 # Dexie schema (outbox + cached views)
│   │   │   └── syncEngine.ts         # background push/pull orchestration
│   │   ├── pages/
│   │   │   ├── WorkerPortal/  SupervisorDashboard/  AdminDashboard/  Login/
│   │   ├── store/                    # Zustand: auth/session + sync-status UI state
│   │   └── types/
│   ├── tailwind.config.ts
│   ├── vite.config.ts                # includes vite-plugin-pwa (Workbox)
│   └── package.json
├── docs/                              # architecture notes, API reference export
├── docker-compose.yml                 # postgres + backend (+ ollama, optional profile)
└── .kiro/specs/karmic/                # this spec
```

## 9. API design (v1, REST, JSON)

Auth: `Authorization: Bearer <jwt>` on every route except `/auth/login`. All list endpoints are
site-scoped/role-scoped server-side.

| Method & Path | Role | Purpose |
|---|---|---|
| `POST /auth/login` | any | phone+PIN or email+password → access+refresh token |
| `POST /auth/refresh` | any | rotate refresh token → new access token |
| `POST /auth/logout` | any | revoke refresh token |
| `POST /auth/device` | any | register device fingerprint + optional public key |
| `GET /admin/workers` / `POST` / `PATCH /{id}` | admin | manage workers (deactivate, not delete) |
| `GET /admin/sites` / `POST` | admin | manage sites |
| `GET /admin/wage-policies` / `POST` | admin | create/version wage policies |
| `GET /admin/conflicts` / `POST /{id}/resolve` | admin | conflict queue + resolution |
| `GET /admin/analytics` | admin | attendance rate, totals, outstanding advances |
| `POST /worklog/attendance` | supervisor | record check-in/out/absent/leave |
| `POST /worklog/attendance/ack` | worker | acknowledge a day's entries |
| `POST /worklog/piece-rate` | supervisor | log piece-rate output |
| `POST /worklog/overtime` | supervisor | log + approve overtime |
| `GET /worklog/{worker_id}` | worker/supervisor/admin | history, paginated |
| `GET /wages/{worker_id}/statement` | worker/supervisor/admin | computed statement for a period |
| `POST /wages/advances` | supervisor/admin | give an advance |
| `POST /wages/deductions` | supervisor/admin | apply deduction / advance recovery |
| `POST /wages/payments` | admin | record a payment |
| `GET /ledger/{entity_id}` | admin | full event history for one entity |
| `GET /ledger/verify` | admin | recompute hash chain, report first mismatch if any |
| `POST /disputes` | worker | raise a dispute on an entry |
| `PATCH /disputes/{id}` | supervisor/admin | move through review → resolved |
| `POST /sync/push` | any device | batch-upload queued offline events |
| `GET /sync/pull?since=<seq>` | any device | incremental catch-up |
| `POST /assist/chat` | worker/supervisor | ask Karmic Assist a question |

## 10. Testing strategy

- **`wage_engine.py` (highest priority):** pure functions, no DB/HTTP — exhaustive Pytest cases for
  overtime rounding, multiple concurrent piece rates, advance partial recovery, policy versioning
  (retroactive statements must reproduce old numbers), fixed-point decimal edge cases.
- **`trust_ledger.py`:** chain-of-custody tests — verify() passes on an untouched chain; mutate one
  payload directly in the test DB and assert verify() reports exactly that `seq`; duplicate
  `client_event_id` is rejected/ignored, not double-applied.
- **`sync_bridge.py`:** idempotent replay of the same batch twice produces no duplicates; two
  conflicting events both persist and both appear in the conflict queue; resolution event references
  both originals.
- **API layer:** FastAPI `TestClient` + a throwaway SQLite DB per test session; one test class per
  router, covering role-based 403s explicitly (e.g. worker cannot call `POST /wages/payments`).
- **AI assist:** test the fallback template path with Ollama mocked as unreachable — this path must
  never raise.
- **Frontend:** Vitest + React Testing Library for the Dexie outbox logic (queue → sync → clear) and
  for wage-statement rendering given a fixed API response; Playwright e2e (stretch, time-permitting) for
  "go offline, log attendance, go online, confirm it synced."
- **Running the suite:** `pytest` in `backend/`, `vitest run` in `frontend/` — both run in CI/locally
  after every phase in the roadmap, so the project stays runnable throughout (see tasks.md).

## 11. Risks, weaknesses, and alternatives considered

| Risk | Impact | Mitigation / alternative chosen |
|---|---|---|
| Multi-device offline consistency at one site | Two offline supervisors could record conflicting attendance | MVP = one-device-offline guarantee; worksite relay server (same code, SQLite) is an explicit stretch phase, not baseline, to avoid overbuilding before the core works |
| Workers can't reliably hold a private key (lost device, shared tablet) | Weakens non-repudiation | Two-tier signing: server signature (Tier 1) already gives tamper-evidence for everyone; client-side Ed25519 (Tier 2) is additive for acknowledgements specifically, not a blocking requirement |
| Device clock can be wrong or deliberately changed to fake a timestamp | False attendance times | Store both `device_timestamp` and `server_received_at`; flag large discrepancies for review instead of trusting device time blindly |
| Ollama/Qwen needs real RAM (small model still ~2-4GB) | AI won't run on every worker's phone | By design AI runs on the backend host only, not per-device; feature is additive and has a non-AI fallback, so this never blocks core use |
| Hand-rolled service worker bugs are a classic offline-PWA failure mode | Silent cache/sync breakage | Use Workbox (via `vite-plugin-pwa`) instead of hand-written SW |
| CRDT-style auto-merge would hide a real human disagreement | Violates "never silently overwrite" | Deliberately chose human-adjudicated conflict queue over automatic merge |
| Floating-point currency math | Off-by-a-paisa bugs, erodes trust | `NUMERIC`/`Decimal` everywhere, enforced via Pydantic types + Postgres column types, tested explicitly |
| Scope creep across 8 features for a hackathon | Nothing finishes | Phased roadmap (tasks.md) where every phase ends in a runnable, tested increment; AI and the worksite relay are explicitly the *last* things built |

## 12. Roadmap

See `tasks.md` for the phase-by-phase implementation checklist mapped back to these requirements.
Each phase is scoped so the project is runnable and tested at the end of it, per your development
instruction.
