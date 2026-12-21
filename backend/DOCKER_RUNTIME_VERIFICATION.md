# KARMIC Backend - Docker Runtime Verification

**Date**: December 21, 2026  
**Environment**: Docker + PostgreSQL  
**Purpose**: Complete end-to-end runtime verification

---

## Prerequisites

- Docker Desktop installed and running
- Docker Compose available
- At least 2GB RAM available for containers
- Ports 5432 and 8000 available

---

## STEP 0: Pre-flight Checks

```bash
# Check Docker is running
docker --version
docker-compose --version

# Check ports are available
netstat -an | findstr "5432 8000"
# Should return nothing (ports free)

# Navigate to backend directory
cd d:\Projects\build\Karmic\backend
```

---

## STEP 1: Generate Initial Migration (ONE TIME)

This must be done BEFORE starting Docker containers.

```bash
# Install Python dependencies locally (if not already done)
pip install -r requirements.txt

# Generate initial Alembic migration
python generate_migration.py
```

**Expected Output:**
```
Generating initial migration...
INFO  [alembic.runtime.migration] Context impl PostgresqlImpl.
INFO  [alembic.runtime.migration] Will assume transactional DDL.
INFO  [alembic.autogenerate.compare] Detected added table 'users'
INFO  [alembic.autogenerate.compare] Detected added table 'sites'
... (11 more tables)
Generating migrations/versions/YYYY_MM_DD_HHMM-xxxxxxxx_initial_schema.py ... done
✓ Initial migration generated successfully
```

**Verify Migration Created:**
```bash
dir app\alembic\versions
# Should show one .py file
```

---

## STEP 2: Build Docker Containers

```bash
# Build containers (this may take 2-3 minutes first time)
docker-compose build

# Expected output:
# [+] Building XX.Xs (XX/XX) FINISHED
# Successfully built <image_id>
# Successfully tagged karmic-backend:latest
```

---

## STEP 3: Start PostgreSQL Only

```bash
# Start just PostgreSQL to verify it works
docker-compose up postgres

# Wait for this output:
# postgres_1  | PostgreSQL init process complete; ready for start up.
# postgres_1  | LOG:  database system is ready to accept connections

# Press Ctrl+C to stop
```

---

## STEP 4: Start All Services

```bash
# Start PostgreSQL and Backend in detached mode
docker-compose up -d

# Check status
docker-compose ps

# Expected output:
# NAME                COMMAND                  SERVICE    STATUS
# karmic-postgres-1   "docker-entrypoint..."   postgres   Up (healthy)
# karmic-backend-1    "sh -c './init_db...."   backend    Up
```

**View Backend Logs:**
```bash
docker-compose logs -f backend

# Expected output:
# Waiting for PostgreSQL to be ready...
# postgres:5432 - accepting connections
# Creating test database if it doesn't exist...
# Running Alembic migrations...
# INFO  [alembic.runtime.migration] Context impl PostgresqlImpl.
# INFO  [alembic.runtime.migration] Will assume transactional DDL.
# INFO  [alembic.runtime.migration] Running upgrade  -> xxxxxxxx, initial_schema
# Database initialization complete!
# Starting KARMIC...
# Database initialized and ledger key loaded.
# INFO:     Started server process [X]
# INFO:     Waiting for application startup.
# INFO:     Application startup complete.
# INFO:     Uvicorn running on http://0.0.0.0:8000
```

---

## STEP 5: Verify Database Tables

```bash
# Connect to PostgreSQL container
docker-compose exec postgres psql -U karmic_user -d karmic_db

# List all tables
\dt

# Expected output: 13 tables
# public | advances            | table | karmic_user
# public | alembic_version     | table | karmic_user
# public | attendance_events   | table | karmic_user
# public | deductions          | table | karmic_user
# public | devices             | table | karmic_user
# public | disputes            | table | karmic_user
# public | ledger_entries      | table | karmic_user
# public | overtime_entries    | table | karmic_user
# public | payments            | table | karmic_user
# public | piece_rate_entries  | table | karmic_user
# public | sites               | table | karmic_user
# public | sync_outbox         | table | karmic_user
# public | users               | table | karmic_user
# public | wage_policies       | table | karmic_user
# public | wage_statements     | table | karmic_user

# Verify test database exists
\l
# Should show karmic_test_db

# Exit psql
\q
```

---

## STEP 6: Test Health Endpoint

```bash
# From host machine
curl http://localhost:8000/health

# Expected output:
# {"status":"healthy","app":"KARMIC","environment":"development"}
```

**Or open in browser:**
```
http://localhost:8000/health
```

---

## STEP 7: Test API Documentation

**Open in browser:**
```
http://localhost:8000/docs
```

**Expected:**
- Swagger UI loads successfully
- Shows 8 API endpoint groups:
  - auth (3 endpoints)
  - worklog (3 endpoints)
  - wages (5 endpoints)
  - admin (8 endpoints)
  - sync (2 endpoints)
  - ledger (2 endpoints)
  - disputes (4 endpoints)
  - assist (1 endpoint)

---

## STEP 8: Run Tests Inside Container

```bash
# Execute pytest inside the backend container
docker-compose exec backend pytest -v

# Expected output (all tests should PASS):
# tests/test_auth.py::test_hash_password PASSED
# tests/test_auth.py::test_verify_password PASSED
# tests/test_auth.py::test_create_access_token PASSED
# tests/test_trust_ledger.py::test_hash_computation PASSED
# tests/test_trust_ledger.py::test_ledger_append PASSED
# tests/test_trust_ledger.py::test_ledger_verification PASSED
# tests/test_wage_engine.py::test_round_money PASSED
# tests/test_wage_engine.py::test_compute_daily_gross PASSED
# tests/test_wage_engine.py::test_compute_overtime_pay PASSED
# tests/test_wage_engine.py::test_compute_piece_rate_pay PASSED
# tests/test_wage_engine.py::test_compute_net PASSED
# tests/test_wage_engine.py::test_decimal_precision PASSED
# 
# ============ XX passed in X.XXs ============
```

**Run with coverage:**
```bash
docker-compose exec backend pytest --cov=app --cov-report=term-missing
```

---

## STEP 9: Seed Test Data

```bash
# Run seed script inside container
docker-compose exec backend python seed_data.py

# Expected output:
# Creating admin user...
# Creating site...
# Creating supervisor...
# Creating workers...
# Creating wage policies...
# Seed data created successfully!
```

---

## STEP 10: Test Authentication API

```bash
# Test login endpoint
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"9000000000\",\"password\":\"admin1234\"}"

# Expected output (JSON):
# {
#   "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
#   "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
#   "token_type": "bearer",
#   "user": {
#     "id": "uuid-here",
#     "phone": "9000000000",
#     "name": "Admin User",
#     "role": "admin"
#   }
# }
```

**Save the access token for next tests:**
```bash
# On Windows CMD:
set TOKEN=<paste_access_token_here>

# On PowerShell:
$TOKEN="<paste_access_token_here>"

# On Linux/Mac:
export TOKEN="<paste_access_token_here>"
```

---

## STEP 11: Test Protected Endpoints

```bash
# Get user profile (requires authentication)
curl http://localhost:8000/api/v1/auth/me \
  -H "Authorization: Bearer %TOKEN%"

# Expected: Returns user object

# List sites (admin only)
curl http://localhost:8000/api/v1/admin/sites \
  -H "Authorization: Bearer %TOKEN%"

# Expected: Returns array of sites
```

---

## STEP 12: Test Wage Calculation

```bash
# Get wage statement for a worker
curl "http://localhost:8000/api/v1/wages/<worker_id>/statement?period_start=2026-12-01&period_end=2026-12-31" \
  -H "Authorization: Bearer %TOKEN%"

# Expected: Returns wage statement with decimal amounts
```

---

## STEP 13: Test TrustLedger Verification

```bash
# Verify ledger integrity
curl http://localhost:8000/api/v1/ledger/verify \
  -H "Authorization: Bearer %TOKEN%"

# Expected output:
# {
#   "is_valid": true,
#   "total_entries": X,
#   "first_mismatch_seq": null
# }
```

---

## STEP 14: Inspect Database Records

```bash
# Connect to database
docker-compose exec postgres psql -U karmic_user -d karmic_db

# Check users
SELECT id, phone, name, role FROM users;

# Check sites
SELECT id, name, location FROM sites;

# Check wage policies
SELECT id, site_id, daily_rate, overtime_multiplier FROM wage_policies;

# Check ledger entries
SELECT seq, operation, created_at FROM ledger_entries ORDER BY seq LIMIT 10;

# Exit
\q
```

---

## STEP 15: Monitor Logs

```bash
# Follow backend logs
docker-compose logs -f backend

# Follow postgres logs
docker-compose logs -f postgres

# View all logs
docker-compose logs

# Stop following: Ctrl+C
```

---

## STEP 16: Cleanup and Restart

```bash
# Stop containers
docker-compose down

# Stop and remove volumes (deletes all data)
docker-compose down -v

# Restart fresh
docker-compose up -d
```

---

## Success Criteria Checklist

- [ ] Docker containers build successfully
- [ ] PostgreSQL container starts and reports healthy
- [ ] Backend container starts without errors
- [ ] Initial migration creates 13 tables + alembic_version
- [ ] Test database (karmic_test_db) is created
- [ ] Health endpoint returns 200 OK
- [ ] API docs load at /docs
- [ ] All pytest tests pass inside container
- [ ] Seed data script runs successfully
- [ ] Authentication endpoint returns valid JWT tokens
- [ ] Protected endpoints require authentication
- [ ] Wage calculations return Decimal amounts
- [ ] TrustLedger verification returns is_valid: true
- [ ] Database tables contain expected structure
- [ ] Logs show no errors or warnings

---

## If All Checks Pass

✅ **KARMIC BACKEND IS PRODUCTION-READY**

The backend has been successfully verified with:
- PostgreSQL database ✓
- All 13 tables created ✓
- Alembic migrations working ✓
- Authentication functional ✓
- Wage calculations accurate ✓
- Trust ledger operational ✓
- API endpoints responding ✓
- Tests passing ✓

---

## If Any Check Fails

Document the failure:

```
Test: <which step failed>
Command: <exact command>
Expected: <what should happen>
Actual: <what happened>
Error: <error message>
Logs: <relevant log entries>
```

Then troubleshoot:

1. **Container won't start**:
   ```bash
   docker-compose logs backend
   docker-compose logs postgres
   ```

2. **Database connection fails**:
   ```bash
   docker-compose exec backend env | grep DATABASE
   docker-compose exec postgres pg_isready -U karmic_user
   ```

3. **Migration fails**:
   ```bash
   docker-compose exec backend alembic current
   docker-compose exec backend alembic history
   ```

4. **Tests fail**:
   ```bash
   docker-compose exec backend pytest -v -s
   docker-compose exec backend pytest tests/<specific_test>.py -v
   ```

---

## Production Deployment Notes

Before deploying to production:

1. **Generate new secrets**:
   ```bash
   # JWT secret (32+ random bytes)
   python -c "import secrets; print(secrets.token_urlsafe(32))"
   
   # Ed25519 private key
   python -c "from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey; from cryptography.hazmat.primitives import serialization; key = Ed25519PrivateKey.generate(); print(key.private_bytes(encoding=serialization.Encoding.PEM, format=serialization.PrivateFormat.PKCS8, encryption_algorithm=serialization.NoEncryption()).decode())"
   ```

2. **Update environment**:
   - Change ENVIRONMENT=production
   - Use strong DATABASE_URL with strong password
   - Restrict BACKEND_CORS_ORIGINS to production domains
   - Remove --reload flag from uvicorn command

3. **Enable HTTPS**:
   - Add nginx reverse proxy
   - Configure SSL certificates
   - Redirect HTTP to HTTPS

4. **Setup monitoring**:
   - Application logs
   - Database performance
   - API response times
   - Error tracking

5. **Configure backups**:
   - Automated PostgreSQL backups
   - Ledger backup strategy
   - Disaster recovery plan

---

**Verification Date**: December 21, 2026  
**Verifier**: AI Agent  
**Next Step**: Execute runtime verification steps
