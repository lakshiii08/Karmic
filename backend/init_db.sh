#!/bin/bash
# Database initialization script for Docker container

set -e

echo "Waiting for PostgreSQL to be ready..."
until pg_isready -h postgres -U karmic_user; do
  sleep 1
done

echo "Creating test database if it doesn't exist..."
psql -h postgres -U karmic_user -d karmic_db -tc "SELECT 1 FROM pg_database WHERE datname = 'karmic_test_db'" | grep -q 1 || \
  psql -h postgres -U karmic_user -d karmic_db -c "CREATE DATABASE karmic_test_db"

echo "Running Alembic migrations..."
alembic upgrade head

echo "Database initialization complete!"
