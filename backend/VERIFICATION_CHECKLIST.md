# KARMIC Backend - Verification Checklist

This checklist should be run on a properly configured Linux/Mac system with Python 3.11+ and PostgreSQL.

---

## Prerequisites

- [ ] Linux, Mac, or WSL2 (not Windows CMD)
- [ ] Python 3.11 or 3.12 installed
- [ ] PostgreSQL 14+ installed and running
- [ ] Git installed
- [ ] curl or httpie for API testing

---

## A. Import Configuration

```bash
cd backend
python3 -c "from app.core.config import settings; print(f'✓ Config OK: {settings.APP_NAME}')"
```

**Expected**: `✓ Config OK: KARMIC`

---

## B. Import Database Module

```bash
python3 -c "from app.core.database import Base, engine; print('✓ Database module OK')"
```

**Expected**: `✓ Database module OK`

---

## C. Import Every Model

```bash
python3 -c "from app.models.user import User, Site, Device; print('✓ User models OK')"
python3 -c "from app.models.wage import WagePolicy, Advance, Deduction, Payment, WageStatement; print('✓ Wage models OK')"
python3 -c "from app.models.attendance import AttendanceEvent, PieceRateEntry, OvertimeEntry; print('✓ Attendance models OK')"
python3 -c "from app.models.ledger import LedgerEntry; print('✓ Ledger model OK')"
python3 -c "from app.models.dispute import Dispute; print('✓ Dispute model OK')"
python3 -c "from app.models.sync import SyncOutbox; print('✓ Sync model OK')"
```

**Expected**: All print "✓ ... OK"

---

## D. Import Every Router

```bash
python3 -c "from app.api.v1 import auth; print('✓ Auth router OK')"
python3 -c "from app.api.v1 import worklog; print('✓ Worklog router OK')"
python3 -c "from app.api.v1 import wages; print('✓ Wages router OK')"
python3 -c "from app.api.v1 import admin; print('✓ Admin router OK')"
python3 -c "from app.api.v1 import sync; print('✓ Sync router OK')"
python3 -c "from app.api.v1 import ledger; print('✓ Ledger router OK')"
python3 -c "from app.api.v1 import disputes; print('✓ Disputes router OK')"
python3 -c "from app.api.v1 import assist; print('✓ Assist router OK')"
```

**Expected**: All print "✓ ... OK"

---

## E. Import Security and CRUD Modules

```bash
python3 -c "from app.core.security import hash_password, verify_password; print('✓ Security OK')"
python3 -c "from app.crud import user; print('✓ CRUD OK')"
```

**Expected**: Both print "✓ ... OK"

---

## F. Import Complete FastAPI Application

```bash
python3 -c "from app.main import app; print(f'✓ FastAPI app OK: {app.title}')"
```

**Expected**: `✓ FastAPI app OK: KARMIC`

---

## G. Run Alembic Migrations Against PostgreSQL

```bash
# Setup database
createdb karmic_db
createdb karmic_test_db

# Update .env with PostgreSQL URL
# DATABASE_URL=postgresql+psycopg://karmic_user:password@localhost/karmic_db

# Run migrations
alembic upgrade head
```

**Verify tables created**:
```bash
psql karmic_db -c "\dt"
```

**Expected output should show 13 tables**:
- users
- sites  
- devices
- wage_policies
- attendance_events
- piece_rate_entries
- overtime_entries
- advances
- deductions
- payments
- wage_statements
- ledger_entries
- sync_outbox
- disputes

---

## H. Run Automated Tests Against PostgreSQL

```bash
# Update .env
# TEST_DATABASE_URL=postgresql+psycopg://karmic_user:password@localhost/karmic_test_db

# Run all tests
pytest -v

# Expected results:
# tests/test_wage_engine.py::test_round_money PASSED
# tests/test_wage_engine.py::test_compute_daily_gross PASSED
# tests/test_wage_engine.py::test_compute_overtime_pay PASSED
# tests/test_wage_engine.py::test_compute_piece_rate_pay PASSED
# tests/test_wage_engine.py::test_compute_net PASSED
# tests/test_wage_engine.py::test_compute_outstanding_advance PASSED
# tests/test_wage_engine.py::test_decimal_precision PASSED
# tests/test_trust_ledger.py::test_hash_computation PASSED
# tests/test_trust_ledger.py::test_ledger_append PASSED
# tests/test_trust_ledger.py::test_ledger_verification_valid PASSED
# tests/test_trust_ledger.py::test_ledger_verification_tampered PASSED
# tests/test_auth.py::test_login_success PASSED
# tests/test_auth.py::test_login_invalid_password PASSED
# tests/test_auth.py::test_login_nonexistent_user PASSED
# tests/test_auth.py::test_get_current_user PASSED
```

**Expected**: ALL tests PASS

---

## I. Test Features

### I.1 Authentication

```bash
# Seed data first
python seed_data.py

# Test login
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"phone":"9000000000","password":"admin1234"}'
```

**Expected**: Returns `access_token`, `refresh_token`, and user object

**Save token**: `export TOKEN="<access_token_here>"`

### I.2 Work Logs

```bash
# Create attendance event
curl -X POST http://localhost:8000/api/v1/worklog/attendance \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "<worker_id>",
    "site_id": "<site_id>",
    "event_type": "check_in",
    "device_timestamp": "2026-12-21T08:00:00Z",
    "client_event_id": "test-event-123"
  }'
```

**Expected**: Returns created attendance event with 201 status

### I.3 Approvals

```bash
# Log overtime (supervisor/admin only)
curl -X POST http://localhost:8000/api/v1/worklog/overtime \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "<worker_id>",
    "hours": 2.5,
    "work_date": "2026-12-21",
    "client_event_id": "test-overtime-123"
  }'
```

**Expected**: Returns overtime entry with `approved_by` field set

### I.4 Wages

```bash
# Generate wage statement
curl "http://localhost:8000/api/v1/wages/<worker_id>/statement?period_start=2026-12-01&period_end=2026-12-31" \
  -H "Authorization: Bearer $TOKEN"
```

**Expected**: Returns wage statement with:
- `gross` (Decimal)
- `overtime_pay` (Decimal)
- `piece_rate_pay` (Decimal)
- `advances_recovered` (Decimal)
- `deductions_total` (Decimal)
- `net` (Decimal)

**Verify**: All amounts are Decimal (2 decimal places), `net = gross + overtime + piece_rate - advances - deductions`

### I.5 TrustLedger

```bash
# Verify ledger integrity
curl http://localhost:8000/api/v1/ledger/verify \
  -H "Authorization: Bearer $TOKEN"
```

**Expected**: Returns `{"is_valid": true, "total_entries": N, "first_mismatch_seq": null}`

**Manual Tamper Test**:
```sql
-- Connect to database
psql karmic_db

-- Tamper with a ledger entry
UPDATE ledger_entries SET payload = '{"tampered": true}' WHERE seq = 2;

-- Exit psql
\q
```

```bash
# Verify again
curl http://localhost:8000/api/v1/ledger/verify \
  -H "Authorization: Bearer $TOKEN"
```

**Expected**: Returns `{"is_valid": false, "first_mismatch_seq": 2, "error_message": "..."}`

### I.6 Synchronization

```bash
# Test push sync
curl -X POST http://localhost:8000/api/v1/sync/push \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "device_id": "test-device-1",
    "events": [
      {
        "client_event_id": "sync-test-1",
        "entity_type": "attendance",
        "payload": {
          "worker_id": "<worker_id>",
          "event_type": "check_in"
        }
      }
    ]
  }'
```

**Expected**: Returns results with `applied: 1`

```bash
# Push same event again (idempotency test)
curl -X POST http://localhost:8000/api/v1/sync/push \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '<same payload>'
```

**Expected**: Returns results with `duplicates: 1`, `applied: 0`

---

## J. Start Server and Verify

```bash
# Start server
uvicorn app.main:app --reload
```

**Expected output**:
```
Starting KARMIC...
Database initialized and ledger key loaded.
INFO:     Started server process
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://127.0.0.1:8000
```

### J.1 Health Endpoint

```bash
curl http://localhost:8000/health
```

**Expected**: 
```json
{
  "status": "healthy",
  "app": "KARMIC",
  "environment": "development"
}
```

### J.2 API Documentation

Open in browser: `http://localhost:8000/docs`

**Expected**: 
- Swagger UI loads
- Shows all 8 API groups (auth, worklog, wages, admin, sync, ledger, disputes, assist)
- Shows 30+ endpoints
- "Try it out" functionality works

---

## Summary Checklist

- [ ] A. Configuration imports ✓
- [ ] B. Database module imports ✓
- [ ] C. All models import ✓
- [ ] D. All routers import ✓
- [ ] E. Security and CRUD import ✓
- [ ] F. Main app imports ✓
- [ ] G. Alembic migrations create 13 tables ✓
- [ ] H. All automated tests pass ✓
- [ ] I.1 Authentication works ✓
- [ ] I.2 Work logs can be created ✓
- [ ] I.3 Supervisor approvals work ✓
- [ ] I.4 Wage calculations are accurate ✓
- [ ] I.5 TrustLedger detects tampering ✓
- [ ] I.6 Sync prevents duplicates and handles conflicts ✓
- [ ] J.1 Health endpoint responds ✓
- [ ] J.2 API docs load and work ✓

---

## If All Checks Pass

The backend is **PRODUCTION-READY** ✅

Proceed with:
1. Load testing
2. Security audit
3. Production deployment configuration
4. Monitoring setup
5. Backup procedures

---

## If Any Check Fails

**DO NOT PROCEED TO PRODUCTION**

Document:
- Which check failed
- Error message
- Expected vs actual behavior
- System configuration details

Fix the issue and re-run all checks from the beginning.

