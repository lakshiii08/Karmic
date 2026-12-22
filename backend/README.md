# KARMIC Backend

**Every Work Counts. Every Wage Matters.**

Complete backend implementation for KARMIC - an Offline-Capable Wage & Work-Log Accountability System.

## Overview

KARMIC backend is built with:
- **FastAPI** - Modern async Python web framework
- **PostgreSQL** - Primary database with SQLAlchemy 2.0 ORM
- **Pydantic** - Request/response validation and settings management
- **JWT** - Secure authentication with Argon2 password hashing
- **Trust Ledger** - Immutable audit trail with SHA-256 hash chaining and Ed25519 signatures

## Features Implemented

### ✅ Core Features
- **User Authentication** - JWT-based auth with role-based access control (Worker/Supervisor/Admin)
- **Work Log Management** - Attendance tracking, piece-rate entries, overtime logging
- **Wage Engine** - Deterministic wage calculations using Decimal arithmetic
- **Trust Ledger** - Append-only immutable event log with tamper detection
- **Offline Sync** - Push/pull synchronization with conflict detection
- **Advance & Deduction Tracking** - Advance management and recovery tracking
- **Payment Recording** - Payment history and wage statements
- **Dispute Management** - Worker dispute raising and supervisor resolution
- **AI Assist** - Optional Ollama integration for wage explanations (with template fallback)

### 📊 Database Schema
- **Users** - Workers, supervisors, admins with sites and devices
- **Sites** - Work locations with supervisor assignments
- **Wage Policies** - Versioned wage policies with effective dates
- **Attendance Events** - Check-in/out, absent, half-day, leave tracking
- **Piece Rate Entries** - Quantity-based work logging
- **Overtime Entries** - Approved overtime hours
- **Advances & Deductions** - Financial tracking with ledger integration
- **Payments** - Payment recording with multiple methods
- **Wage Statements** - Computed wage summaries per period
- **Ledger Entries** - Immutable audit trail with hash chain
- **Disputes** - Worker dispute tracking and resolution
- **Sync Outbox** - Offline event queue for synchronization

## Installation

### Prerequisites
- Python 3.11 or higher
- PostgreSQL 14 or higher
- (Optional) Ollama for AI assist features

### 1. Clone and Navigate
```bash
cd backend
```

### 2. Create Virtual Environment
```bash
python -m venv venv

# Windows
venv\Scripts\activate

# Unix/MacOS
source venv/bin/activate
```

### 3. Install Dependencies
```bash
pip install -r requirements.txt
# or
pip install -e .
```

### 4. Set Up PostgreSQL Database
```sql
CREATE DATABASE karmic_db;
CREATE DATABASE karmic_test_db;
CREATE USER karmic_user WITH PASSWORD 'karmic_password';
GRANT ALL PRIVILEGES ON DATABASE karmic_db TO karmic_user;
GRANT ALL PRIVILEGES ON DATABASE karmic_test_db TO karmic_user;
```

### 5. Configure Environment
```bash
cp .env.example .env
```

Edit `.env` and update:
- `DATABASE_URL` - Your PostgreSQL connection string
- `JWT_SECRET_KEY` - Generate a secure random key (min 32 characters)
- `BACKEND_CORS_ORIGINS` - Frontend URL (default: `["http://localhost:5173"]`)

### 6. Run Database Migrations
```bash
alembic upgrade head
```

### 7. (Optional) Generate Server Signing Key
```python
from cryptography.hazmat.primitives.asymmetric import ed25519
key = ed25519.Ed25519PrivateKey.generate()
private_bytes = key.private_bytes(
    encoding=serialization.Encoding.Raw,
    format=serialization.PrivateFormat.Raw,
    encryption_algorithm=serialization.NoEncryption()
)
print(private_bytes.hex())
```
Add the hex string to `.env` as `SERVER_ED25519_PRIVATE_KEY`.

## Running the Server

### Development Mode
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Production Mode
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

The API will be available at: `http://localhost:8000`

API Documentation (Swagger UI): `http://localhost:8000/docs`

## API Endpoints

### Authentication (`/api/v1/auth`)
- `POST /auth/login` - User login (returns JWT tokens)
- `POST /auth/refresh` - Refresh access token
- `GET /auth/me` - Get current user info
- `POST /auth/device` - Register device for offline sync

### Work Logs (`/api/v1/worklog`)
- `POST /worklog/attendance` - Record attendance event
- `GET /worklog/attendance/{worker_id}` - Get attendance history
- `POST /worklog/piece-rate` - Log piece-rate work
- `POST /worklog/overtime` - Log and approve overtime

### Wages (`/api/v1/wages`)
- `POST /wages/advances` - Give advance to worker
- `POST /wages/deductions` - Apply deduction
- `POST /wages/payments` - Record payment (admin only)
- `GET /wages/{worker_id}/statement` - Generate wage statement

### Admin (`/api/v1/admin`)
- `POST /admin/workers` - Create worker
- `GET /admin/workers` - List workers
- `PATCH /admin/workers/{id}` - Update worker
- `DELETE /admin/workers/{id}` - Deactivate worker
- `POST /admin/sites` - Create site
- `GET /admin/sites` - List sites
- `POST /admin/wage-policies` - Create wage policy
- `GET /admin/dashboard` - Get dashboard statistics

### Ledger (`/api/v1/ledger`)
- `GET /ledger/entries` - Get ledger entries
- `GET /ledger/verify` - Verify ledger integrity

### Sync (`/api/v1/sync`)
- `POST /sync/push` - Push offline events to server
- `GET /sync/pull` - Pull server updates

### Disputes (`/api/v1/disputes`)
- `POST /disputes` - Create dispute
- `GET /disputes` - List disputes
- `PATCH /disputes/{id}` - Update dispute status

### AI Assist (`/api/v1/assist`)
- `POST /assist/chat` - Ask wage-related question

## Testing

### Run All Tests
```bash
pytest
```

### Run with Coverage
```bash
pytest --cov=app --cov-report=html
```

### Run Specific Test Files
```bash
pytest tests/test_auth.py
pytest tests/test_wage_engine.py
pytest tests/test_trust_ledger.py
```

## Project Structure

```
backend/
├── app/
│   ├── core/
│   │   ├── config.py          # Configuration management
│   │   ├── database.py        # Database connection
│   │   └── security.py        # Authentication & authorization
│   ├── models/                # SQLAlchemy ORM models
│   │   ├── user.py
│   │   ├── wage.py
│   │   ├── attendance.py
│   │   ├── ledger.py
│   │   ├── dispute.py
│   │   └── sync.py
│   ├── schemas/               # Pydantic schemas
│   │   ├── user.py
│   │   ├── wage.py
│   │   ├── attendance.py
│   │   ├── ledger.py
│   │   ├── dispute.py
│   │   └── sync.py
│   ├── api/v1/                # API endpoints
│   │   ├── auth.py
│   │   ├── worklog.py
│   │   ├── wages.py
│   │   ├── admin.py
│   │   ├── ledger.py
│   │   ├── sync.py
│   │   ├── disputes.py
│   │   └── assist.py
│   ├── services/              # Business logic
│   │   ├── wage_engine.py     # Wage calculations
│   │   ├── trust_ledger.py    # Hash chaining & signatures
│   │   ├── sync_bridge.py     # Offline synchronization
│   │   └── ai_assist.py       # AI explanations
│   ├── crud/                  # Database operations
│   │   └── user.py
│   ├── alembic/               # Database migrations
│   └── main.py                # FastAPI application
├── tests/                     # Test suite
│   ├── conftest.py
│   ├── test_auth.py
│   ├── test_wage_engine.py
│   └── test_trust_ledger.py
├── .env.example               # Environment template
├── alembic.ini                # Alembic configuration
├── pyproject.toml             # Project dependencies
├── requirements.txt           # Pip dependencies
└── README.md                  # This file
```

## Security Features

1. **Password Hashing** - Argon2 (industry standard for password security)
2. **JWT Tokens** - Short-lived access tokens + long-lived refresh tokens
3. **Role-Based Access Control** - Enforced at API level
4. **Hash Chaining** - SHA-256 for ledger integrity
5. **Digital Signatures** - Ed25519 for non-repudiation
6. **SQL Injection Protection** - Parameterized queries via SQLAlchemy
7. **CORS Protection** - Configured origins only

## Wage Engine - Deterministic Calculations

All wage calculations use `Decimal` arithmetic to prevent floating-point errors:

- **Daily Gross** = `days_present × base_rate + half_days × base_rate × 0.5`
- **Overtime Pay** = `hours × hourly_rate × overtime_multiplier`
- **Piece Rate Pay** = `Σ(quantity × rate_snapshot)`
- **Net Pay** = `gross + overtime + piece_rate - advances_recovered - deductions`

**Critical**: The AI assistant NEVER calculates wages - it only explains pre-computed numbers from the wage engine.

## Trust Ledger - Tamper Detection

Every mutating action is recorded in an append-only ledger:

1. **Hash Computation**: `SHA-256(payload || prev_hash || seq)`
2. **Server Signature**: Ed25519 signature of the hash
3. **Chain Verification**: Recompute all hashes and compare
4. **Tamper Detection**: First mismatch indicates tampering point

Database permissions prevent UPDATE/DELETE on ledger table.

## Offline Sync - Conflict Handling

1. Device generates UUID as `client_event_id`
2. Events queued locally while offline
3. On reconnection, events pushed to server
4. Server checks `client_event_id` for duplicates
5. Conflicting events (same worker/date, different device) flagged for manual resolution
6. Both versions preserved in ledger

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `TEST_DATABASE_URL` | Test database URL | Required |
| `JWT_SECRET_KEY` | JWT signing key | Required |
| `JWT_ALGORITHM` | JWT algorithm | HS256 |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime | 15 |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token lifetime | 7 |
| `BACKEND_CORS_ORIGINS` | Allowed origins (JSON array) | `[]` |
| `SERVER_ED25519_PRIVATE_KEY` | Server signing key (hex) | Auto-generated |
| `OLLAMA_BASE_URL` | Ollama API URL | http://localhost:11434 |
| `OLLAMA_MODEL` | Ollama model name | qwen2.5:1.5b |
| `OLLAMA_TIMEOUT` | Ollama request timeout (seconds) | 10 |
| `BUSINESS_TIMEZONE` | IANA timezone that decides which calendar date an attendance event or wage period belongs to. Attendance timestamps are stored as naive local time in this zone; the date part is the work date. Needs the `tzdata` package on Windows. | Asia/Kolkata |

## Troubleshooting

### Database Connection Error
```
sqlalchemy.exc.OperationalError: could not connect to server
```
**Solution**: Verify PostgreSQL is running and `DATABASE_URL` is correct.

### Alembic Migration Error
```
alembic.util.exc.CommandError: Can't locate revision identified by 'xyz'
```
**Solution**: Drop database and recreate, then run `alembic upgrade head`.

### Import Errors
```
ModuleNotFoundError: No module named 'app'
```
**Solution**: Ensure you're in the `backend/` directory and virtual environment is activated.

### CORS Errors
```
Access to fetch at 'http://localhost:8000' from origin 'http://localhost:5173' has been blocked
```
**Solution**: Add frontend URL to `BACKEND_CORS_ORIGINS` in `.env`.

## Development Notes

- All monetary values use `Decimal` for precision
- Database models use UUID primary keys (safe for offline generation)
- API responses use Pydantic models with `from_attributes=True`
- Async/await used throughout for better performance
- Trust ledger initialized on application startup
- Tests use SQLite in-memory database for speed

## Production Deployment

1. Use PostgreSQL (not SQLite) in production
2. Set strong `JWT_SECRET_KEY` (min 32 random characters)
3. Generate and securely store `SERVER_ED25519_PRIVATE_KEY`
4. Use environment variables, never commit `.env`
5. Enable HTTPS/TLS for all API communication
6. Use process manager (systemd, supervisor) for Uvicorn
7. Set up database backups
8. Monitor ledger verification regularly
9. Consider read replicas for dashboard queries
10. Rate limit authentication endpoints

## License

Part of the KARMIC project - refer to main repository for license details.

## Support

For issues, questions, or contributions, refer to the main KARMIC repository.
