FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements and install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Make init script executable
RUN chmod +x init_db.sh || true

# Expose port
EXPOSE 8000

# Run initialization script then start server
CMD ["sh", "-c", "./init_db.sh && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"]
