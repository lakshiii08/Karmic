# KARMIC Backend - Quick Start Guide

Get the backend running in 5 minutes!

## Option 1: Docker Compose (Recommended)

```bash
# Start PostgreSQL and backend
docker-compose up

# In another terminal, seed the database
docker-compose exec backend python seed_data.py

# Access API at http://localhost:8000
# API docs at http://localhost:8000/docs
```

## Option 2: Local Installation

### 1. Install Dependencies
```bash
# Create and activate virtual environment
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install packages
pip install -r requirements.txt
```

### 2. Set Up PostgreSQL
```bash
# Install PostgreSQL (if not already installed)
# Windows: Download from postgresql.org
# MacOS: brew install postgresql
# Linux: sudo apt-get install postgresql

# Create database
createdb karmic_db
createdb karmic_test_db

# Or using psql:
psql -U postgres
CREATE DATABASE karmic_db;
CREATE DATABASE karmic_test_db;
CREATE USER karmic_user WITH PASSWORD 'karmic_password';
GRANT ALL PRIVILEGES ON DATABASE karmic_db TO karmic_user;
GRANT ALL PRIVILEGES ON DATABASE karmic_test_db TO karmic_user;
\q
```

### 3. Configure Environment
```bash
# Copy environment template
cp .env.example .env

# Edit .env and set:
DATABASE_URL=postgresql+psycopg://karmic_user:karmic_password@localhost:5432/karmic_db
TEST_DATABASE_URL=postgresql+psycopg://karmic_user:karmic_password@localhost:5432/karmic_test_db
JWT_SECRET_KEY=your-very-long-random-secret-key-min-32-characters-long
```

### 4. Initialize Database
```bash
# Run migrations
alembic upgrade head

# Seed with sample data
python seed_data.py
```

### 5. Start Server
```bash
# Development mode (with auto-reload)
uvicorn app.main:app --reload

# Production mode
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

### 6. Verify Installation
```bash
# Check health
curl http://localhost:8000/health

# View API docs
# Open browser: http://localhost:8000/docs
```

## Test Accounts

After running `seed_data.py`:

| Role | Phone | Password | PIN |
|------|-------|----------|-----|
| Admin | 9000000000 | admin1234 | 1234 |
| Supervisor | 9000000001 | super1234 | 1234 |
| Worker | 9000001000 | worker1234 | 1234 |
| Worker | 9000001001 | worker1234 | 1234 |
| Worker | 9000001002 | worker1234 | 1234 |

## Quick API Test

```bash
# Login as admin
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"phone":"9000000000","password":"admin1234"}'

# Save the access_token from response, then:
export TOKEN="your_access_token_here"

# Get current user info
curl http://localhost:8000/api/v1/auth/me \
  -H "Authorization: Bearer $TOKEN"

# Get dashboard stats
curl http://localhost:8000/api/v1/admin/dashboard \
  -H "Authorization: Bearer $TOKEN"
```

## Run Tests

```bash
# Run all tests
pytest

# Run with coverage
pytest --cov=app --cov-report=html

# Run specific test file
pytest tests/test_auth.py -v
```

## Common Issues

### Database Connection Error
```
sqlalchemy.exc.OperationalError: could not connect to server
```
**Fix**: Ensure PostgreSQL is running: `sudo service postgresql start` (Linux) or check Services (Windows)

### Port Already in Use
```
ERROR: [Errno 98] Address already in use
```
**Fix**: Change port: `uvicorn app.main:app --port 8001`

### Module Not Found
```
ModuleNotFoundError: No module named 'app'
```
**Fix**: Ensure you're in the `backend/` directory and virtual environment is activated

## Next Steps

1. **Frontend Integration**: Update frontend `.env` with `VITE_API_BASE_URL=http://localhost:8000/api/v1`
2. **AI Features**: Install Ollama and run `ollama pull qwen2.5:1.5b` for AI assist
3. **Production**: Follow production deployment guide in README.md
4. **API Exploration**: Open http://localhost:8000/docs for interactive API documentation

## Need Help?

- **API Documentation**: http://localhost:8000/docs
- **Full README**: See README.md for detailed documentation
- **Project Specs**: See ../requirements.md and ../design.md

---

**You're all set! Start building with KARMIC. 🚀**
