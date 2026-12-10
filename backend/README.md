# FinTrack Backend

Go modular monolith API for FinTrack.

## Quick Start

1. Start PostgreSQL:
   ```bash
   docker compose up -d postgres
   ```
2. Run database migrations:
   ```bash
   docker compose --profile tools run --rm migrate
   ```
3. Run the API:
   ```bash
   go run ./cmd/api
   ```
