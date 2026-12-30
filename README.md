# FinTrack

Personal finance management web application focused on **payday-oriented budgeting**, **dynamic daily safe limit**, and clear separation between **actual cash position** and **spendable variable budget** (Indonesian Rupiah / IDR).

## Documentation

- [GUIDEBOOK.md](docs/GUIDEBOOK.md) — **Panduan Pengguna Lengkap & Developer Deployment Guidebook**
- [01-FinTrack-PRD.md](docs/01-FinTrack-PRD.md) — Product Requirements Document
- [02-FinTrack-System-Design-Document.md](docs/02-FinTrack-System-Design-Document.md) — System Design Document (Modular Monolith)
- [03-FinTrack-ERD.md](docs/03-FinTrack-ERD.md) — Entity Relationship Diagram & PostgreSQL Schema
- [04-FinTrack-Security.md](docs/04-FinTrack-Security.md) — Security Guidelines & Production Checklist
- [05-FinTrack-API-Documentation.md](docs/05-FinTrack-API-Documentation.md) — REST API Developer Guide
- [backend/api/openapi.yaml](backend/api/openapi.yaml) — OpenAPI 3.1 Specification

## Architecture

- **Backend (`backend/`):** Go modular monolith (`identity`, `profile`, `category`, `transaction`, `budget`, `report`) using Chi, `pgx/v5`, PostgreSQL 16, integer IDR (`BIGINT` / `int64`), Argon2id password hashing, HS256 JWT + rotating HttpOnly refresh tokens with reuse detection, rate limiting, and `Idempotency-Key` support.
- **Frontend (`frontend/`):** React 19 + TypeScript + Vite + Tailwind CSS v4 + React Router + TanStack Query + React Hook Form + Zod (in-memory access token storage with silent HttpOnly refresh).

## Local Development

1. Start PostgreSQL and apply migrations:
   ```bash
   docker compose up -d --wait postgres
   docker compose --profile tools run --rm migrate
   ```
2. Run the Go API:
   ```bash
   cd backend
   go run ./cmd/api
   ```
3. Run the React frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.

## Testing

- **Backend (unit + PostgreSQL integration + E2E):**
  ```bash
  cd backend
  go test -v ./...
  ```
- **Frontend (typecheck + Vitest + production build):**
  ```bash
  cd frontend
  npm run typecheck
  npm run test
  npm run build
  ```

## Production Deployment

Use the hardened production compose file (`docker-compose.prod.yml`) with a `.env.production` containing a strong `AUTH_JWT_SECRET` (>= 32 random chars) and TLS termination in front of the Nginx container:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production --profile tools run --rm migrate
```

## Database Backup

- PowerShell: `.\scripts\backup-db.ps1`
- Bash: `./scripts/backup-db.sh`
