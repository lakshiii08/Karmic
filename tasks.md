# KARMIC — Implementation Roadmap

Status: **planning only — no implementation started.** This is the checklist that will be executed
phase by phase once you approve the plan in `requirements.md` and `design.md`. Each phase ends with the
project installable and runnable, with its own tests passing, before the next phase starts.

- [ ] **Phase 0 — Scaffolding**
  - [ ] Backend: FastAPI app skeleton, `/health` endpoint, `pyproject.toml`, SQLAlchemy engine wired to
        `DATABASE_URL` (defaults to local SQLite file for dev)
  - [ ] Frontend: Vite + React + TS + Tailwind scaffold, one placeholder route
  - [ ] `docker-compose.yml` with Postgres service (backend still defaults to SQLite until Phase 1+)
  - [ ] Pytest + Vitest wired up with one trivial passing test each
  - [ ] _Checkpoint:_ `uvicorn` serves `/health`, `npm run dev` serves the placeholder page, both test
        suites pass

- [ ] **Phase 1 — Auth & Users** (reqs §4.8.1, §5.3)
  - [ ] `users`, `sites`, `devices` models + Alembic migration
  - [ ] JWT login/refresh/logout, Argon2 PIN/password hashing, role dependency
  - [ ] Admin endpoints: create/deactivate worker, create site
  - [ ] Minimal login page (role-aware redirect) in frontend
  - [ ] Tests: auth flows, role-based 403s
  - [ ] _Checkpoint:_ can log in as each of the 3 roles; protected routes reject the wrong role

- [ ] **Phase 2 — WorkLog** (reqs §4.1)
  - [ ] `attendance_events`, `piece_rate_entries`, `overtime_entries` models + migration
  - [ ] Endpoints: record attendance / piece-rate / overtime, fetch history
  - [ ] Supervisor Dashboard: record attendance UI; Worker Portal: view-only attendance list
  - [ ] Tests: create/read, idempotency key uniqueness enforced
  - [ ] _Checkpoint:_ supervisor logs a day's attendance, worker sees it

- [ ] **Phase 3 — TrustLedger** (reqs §4.3)
  - [ ] `ledger_entries` model, DB-permission lockdown (no UPDATE/DELETE grant)
  - [ ] `trust_ledger.py`: hash chaining + server-side Ed25519 signing
  - [ ] Wire every Phase-2 write to also append a ledger row
  - [ ] `GET /ledger/verify`
  - [ ] Tests: chain integrity, tamper detection, verify() pinpoints the bad `seq`
  - [ ] _Checkpoint:_ every WorkLog action is now also auditable; verify endpoint passes on a clean DB
        and correctly fails on a manually-edited row in a test

- [ ] **Phase 4 — Wage Engine** (reqs §4.2)
  - [ ] `wage_policies`, `advances`, `deductions`, `payments`, `wage_statements` models + migration
  - [ ] `wage_engine.py` pure functions (Decimal-based): gross/overtime/piece-rate/net
  - [ ] Endpoints: advances, deductions, payments, statement generation
  - [ ] Worker Portal: earnings + statement view; Admin: payments recording
  - [ ] Tests: the exhaustive wage-math cases from design.md §10 — this is the module with the most
        tests in the whole project
  - [ ] _Checkpoint:_ a full worker wage statement computes correctly end to end, with tests proving it

- [ ] **Phase 5 — SyncBridge & Offline PWA** (reqs §4.4, NFR offline-first)
  - [ ] `vite-plugin-pwa` (Workbox) + manifest; app shell works offline
  - [ ] Dexie outbox schema; optimistic writes from WorkLog/Wage UI go through the outbox first
  - [ ] `POST /sync/push`, `GET /sync/pull`, conflict detection + `sync_outbox`/conflict tables
  - [ ] Admin conflict-resolution queue UI
  - [ ] Tests: duplicate replay is a no-op; conflicting events both persist and surface in the queue
  - [ ] _Checkpoint:_ go offline, record attendance, go back online, confirm it syncs and shows up in
        the ledger with no duplicates
  - [ ] _Stretch, only if time remains:_ worksite relay (FastAPI on SQLite for LAN-only multi-device use)

- [ ] **Phase 6 — Karmic Assist** (reqs §4.5)
  - [ ] `ai_assist.py`: Ollama client, prompt template, Hindi/English template fallback
  - [ ] `POST /assist/chat`
  - [ ] Chat widget in Worker Portal / Supervisor Dashboard
  - [ ] Tests: fallback path works with Ollama mocked unreachable; numbers in the AI response always
        match the Wage Engine's numbers for that query
  - [ ] _Checkpoint:_ ask "why is my pay low this week" with Ollama running, then with it stopped —
        both give a correct, numbers-grounded answer

- [ ] **Phase 7 — Admin Dashboard & Analytics** (reqs §4.8)
  - [ ] Wage policy management UI (versioned, effective-dated)
  - [ ] Ledger/audit explorer UI
  - [ ] Analytics: attendance rate, total wages paid, outstanding advances
  - [ ] _Checkpoint:_ admin can manage the whole worker lifecycle and see system-wide numbers

- [ ] **Phase 8 — Polish & demo readiness**
  - [ ] Responsive pass across mobile/tablet/desktop breakpoints
  - [ ] Seed script with realistic demo data (workers, a few days of mixed online/offline activity,
        one deliberate conflict, one dispute)
  - [ ] README with setup steps and a scripted demo walkthrough for judges
  - [ ] Full `pytest` + `vitest run` pass, manual offline-demo run-through

## Traceability

Every phase cites the requirement sections it satisfies, so at the end you can point to
`requirements.md` §4.x and `design.md` and show exactly where and how it's implemented and tested.
