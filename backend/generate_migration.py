#!/usr/bin/env python3
"""
Generate initial Alembic migration if none exists.
Run this before starting the Docker containers.
"""
import os
import sys
from pathlib import Path

# Add backend directory to path
backend_dir = Path(__file__).parent
sys.path.insert(0, str(backend_dir))

def main():
    versions_dir = backend_dir / "app" / "alembic" / "versions"
    
    # Check if migrations already exist
    if versions_dir.exists() and list(versions_dir.glob("*.py")):
        print("✓ Migrations already exist")
        return 0
    
    print("Generating initial migration...")
    os.chdir(backend_dir)
    
    # Generate migration
    exit_code = os.system('alembic revision --autogenerate -m "initial_schema"')
    
    if exit_code == 0:
        print("✓ Initial migration generated successfully")
        # List the created file
        if versions_dir.exists():
            migration_files = list(versions_dir.glob("*.py"))
            if migration_files:
                print(f"  Created: {migration_files[0].name}")
    else:
        print("✗ Failed to generate migration")
        return 1
    
    return 0

if __name__ == "__main__":
    sys.exit(main())
