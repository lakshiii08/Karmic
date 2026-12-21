# KARMIC — Requirements

**Tagline:** Every Work Counts. Every Wage Matters.

## 1. Problem Statement

Informal workers (daily-wage, piece-rate, gig/contract labor) frequently lose wage disputes because
there is no trustworthy record of attendance, hours, piece-rate output, overtime, advances, and
deductions. Internet connectivity at worksites is unreliable, so paper registers or ad-hoc phone notes
are used instead — these are easy to alter after the fact, which erodes trust on both sides (workers
suspect underpayment, employers suspect false claims).

## 2. Goal

Build an **offline-first** workforce & wage management system where:
- Every work/wage event is captured as soon as it happens, even with zero connectivity.
- Once captured, a record can never be silently changed — only *appended to* with a new, signed event.
- Wage numbers are always produced by deterministic code, never by the AI.
- An optional local AI assistant explains wage/attendance concepts in Hindi or English without calling
  the cloud.

## 3. Roles

| Role | Can do |
|---|---|
| **Worker** | View own attendance/earnings, acknowledge logged work, raise disputes |
| **Supervisor** | Record attendance, verify piece-rate/overtime, approve advances at site level |
| **Admin** | Manage workers, sites, wage policies, payments, view audit history, resolve conflicts/disputes |

All requirements below use "SHALL" for mandatory behavior, in EARS style
(`WHEN <trigger> THE SYSTEM SHALL <behavior>`).

## 4. Functional Requirements

### 4.1 WorkLog

1. WHEN a supervisor records a worker's check-in or check-out, THE SYSTEM SHALL store it as a new
   attendance event with worker id, site id, device id, device-local timestamp, and the recording
   user's id.
2. WHEN a supervisor logs piece-rate output for a worker, THE SYSTEM SHALL capture task type,
   quantity, the wage-policy rate in effect at that moment, and the date.
3. WHEN overtime hours are recorded, THE SYSTEM SHALL require a supervisor (or admin) id as the
   approver before the hours count toward wages.
4. WHEN a worker opens their portal, THE SYSTEM SHALL let them acknowledge (digitally sign) a day's
   logged attendance/output; an acknowledgement SHALL be its own event, not an edit of the original.
5. IF a worker disputes a logged entry, THEN THE SYSTEM SHALL let them attach a dispute to that
   specific event without blocking or altering the original record.
6. THE SYSTEM SHALL work fully offline for all of the above: a supervisor or worker with no network
   connection SHALL be able to record/acknowledge entries, which are queued for later sync.

### 4.2 Wage Engine

1. WHEN a wage statement is requested for a period, THE SYSTEM SHALL compute gross pay, overtime pay,
   piece-rate pay, advances recovered, deductions, and net pay using deterministic Python functions
   only — no AI-generated numbers anywhere in this path.
2. WHEN an advance is given to a worker, THE SYSTEM SHALL record amount, date, and approver, and SHALL
   track its outstanding (unrecovered) balance.
3. WHEN a deduction or partial recovery against an advance is recorded, THE SYSTEM SHALL reduce the
   outstanding balance via a new event, never by editing the original advance record.
4. WHEN wage policy changes (e.g. new piece rate), THE SYSTEM SHALL version the policy with an
   `effective_from` date so past wage statements remain reproducible exactly as originally calculated.
5. THE SYSTEM SHALL round and compute currency values with fixed-point decimal arithmetic (never
   floating point) to avoid rounding drift.

### 4.3 TrustLedger

1. THE SYSTEM SHALL append every mutating action (attendance, piece-rate, overtime, advance,
   deduction, payment, policy change, dispute resolution) as a row in an append-only ledger.
2. THE SYSTEM SHALL NOT provide any UPDATE or DELETE capability on ledger rows at the application or
   database-permission level.
3. WHEN a ledger row is created, THE SYSTEM SHALL compute `hash = SHA-256(payload + previous_hash)`,
   chaining every row to the one before it (per-entity or global chain — see design.md).
4. THE SYSTEM SHALL sign every ledger row's hash with a server-held key at minimum; it SHALL support
   an additional client-side signature (Ed25519) when the acting user has a device-held keypair.
5. WHEN an admin requests ledger verification, THE SYSTEM SHALL recompute the hash chain and report
   the first point of mismatch, if any (tamper detection).

### 4.4 SyncBridge

1. WHILE offline, THE SYSTEM SHALL queue every create-action locally (IndexedDB in the browser) with a
   client-generated UUID (idempotency key).
2. WHEN connectivity returns, THE SYSTEM SHALL push queued events to the server and SHALL ignore any
   event whose idempotency key the server has already applied (duplicate detection).
3. IF two queued events conflict semantically (e.g. two different "present/absent" markings for the
   same worker, same day, from different devices), THEN THE SYSTEM SHALL store both events in the
   ledger and SHALL flag the pair as a conflict requiring human resolution — it SHALL NOT silently
   pick one.
4. WHEN an admin resolves a conflict, THE SYSTEM SHALL record the resolution as a new, signed event
   referencing both original events; the originals SHALL remain untouched and visible.
5. THE SYSTEM SHALL let a device pull all events it is missing since its last successful sync
   (incremental pull by server-assigned sequence number or timestamp).

### 4.5 Karmic Assist (local AI)

1. THE SYSTEM SHALL let a worker or supervisor ask in Hindi or English "why is my pay X" or "how is
   overtime calculated" and receive a plain-language explanation grounded in that worker's actual
   computed numbers.
2. THE SYSTEM SHALL generate the explanation by calling a local Ollama model with the deterministic
   numbers already computed by the Wage Engine; the AI SHALL explain numbers, never compute them.
3. IF the local AI model is not reachable, THEN THE SYSTEM SHALL fall back to a template-based,
   non-AI explanation built from the same numbers, so the feature degrades gracefully and never blocks
   core functionality.

### 4.6 Worker Portal

1. THE SYSTEM SHALL show a worker their attendance history, computed earnings, outstanding advances,
   and past wage statements.
2. THE SYSTEM SHALL let a worker file a dispute against any entry, visible to their supervisor/admin.
3. THE SYSTEM SHALL work offline for viewing previously-synced data (cached in IndexedDB) and queue
   newly-created disputes/acknowledgements for sync.

### 4.7 Supervisor Dashboard

1. THE SYSTEM SHALL let a supervisor view and record attendance for all workers at their site(s).
2. THE SYSTEM SHALL let a supervisor verify piece-rate entries and approve overtime.
3. THE SYSTEM SHALL show the supervisor which of their locally-recorded entries are still unsynced.

### 4.8 Admin Dashboard

1. THE SYSTEM SHALL let an admin manage workers, sites, and wage policies (create/deactivate — never
   hard-delete workers with history, to preserve ledger integrity).
2. THE SYSTEM SHALL let an admin record payments against wage statements and view outstanding balances
   across all workers.
3. THE SYSTEM SHALL give the admin an audit/ledger explorer and a conflict-resolution queue.
4. THE SYSTEM SHALL give the admin basic analytics (attendance rate, total wages paid, outstanding
   advances) computed from the same deterministic engine.

## 5. Non-Functional Requirements

1. **Offline-first:** Attendance, piece-rate/overtime logging, wage viewing, and acknowledgements SHALL
   function with zero network connectivity on a single device.
2. **Never silently overwrite:** No API endpoint SHALL expose a destructive update to a historical
   work/wage/ledger record. Corrections are always new, linked events.
3. **Security:** All endpoints SHALL require authentication; role-based access control SHALL be
   enforced server-side on every request, not just hidden in the UI.
4. **Determinism:** Every rupee shown to a user SHALL be traceable to a pure Python function with a
   unit test; AI SHALL NOT be in the call path of any financial computation.
5. **AI is optional:** The backend, worker/supervisor/admin flows, and sync SHALL work completely with
   Ollama turned off or uninstalled.
6. **Responsiveness:** The UI SHALL be usable on low-end Android phones (common supervisor/worker
   devices) and on desktop, at common breakpoints (mobile/tablet/desktop).
7. **Testability:** The wage engine and ledger hash-chain SHALL have automated Pytest coverage,
   including adversarial tests (tampered row, duplicate idempotency key, conflicting sync events).

## 6. Explicit Non-Goals (for hackathon scope)

- Payroll tax/compliance calculations for any specific jurisdiction.
- Real payment-gateway integration (payments are recorded, not actually disbursed).
- Biometric attendance (face/fingerprint) — out of scope unless later requested.
- Full offline consistency across *multiple devices at the same site* with zero internet is treated as
  a stretch goal (see design.md §9) — the guaranteed MVP offline unit is *one device*.
