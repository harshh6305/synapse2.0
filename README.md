# SYNAPSE — AI-Powered, Self-Healing Distributed File Management System

**Tagline:** *Intelligent Storage. Connected Infrastructure.*

SYNAPSE is a B.Tech final-year Computer Science capstone platform combining distributed chunked file storage, consistent hashing, dynamic replication, self-healing fault recovery, intelligent deduplication/compression/tiering, AI document intelligence (Gemini + RAG + OCR), predictive Scikit-learn storage analytics, and zero-trust cybersecurity.

---

## Architecture & Repository Layout

```text
synapse2.0/
├── src/                  # React + Vite + TypeScript + Tailwind (Neumorphic-Glass UI)
├── backend/              # Express + TypeScript + Prisma + BullMQ + Socket.IO API & Coordinator
├── storage-node/         # Independent Storage Node HTTP service (SYN-NODE-01..04 on 5001..5004)
├── ai-service/           # Python FastAPI service (Gemini GenAI SDK, Tesseract OCR, Scikit-learn)
├── infrastructure/       # NGINX reverse proxy, Prometheus & Grafana provisioning
├── scripts/              # Research benchmark runner (scripts/benchmark.ts)
├── docs/                 # Mermaid diagrams, Postman collection & benchmark outputs
└── docker-compose.yml    # Full multi-container orchestration + optional AI/SecOps/Monitoring profiles
```

---

## Core Engineering Features

1. **Authentication & RBAC (`backend/src/modules/auth`)**: JWT access tokens (15m), rotating HttpOnly refresh cookies, bcrypt password hashing, RFC 6238 TOTP 2FA, 5-attempt lockout, and `ADMIN` / `USER` / `VIEWER` API enforcement.
2. **Distributed Storage Engine (`storage-node/` + `backend/src/modules/storage`)**: 4 independent storage nodes (`5001`–`5004`) with internal-secret authentication, atomic temp-file writes, 4 MiB streaming chunking, SHA-256 verification, gzip compression, AES-256-GCM encryption, and content-based deduplication.
3. **Reliability & Algorithms (`backend/src/algorithms`)**: SHA-256 Consistent Hashing Ring (128 virtual nodes), 5 Load Balancing algorithms (including weighted resource scoring), GF(2^8) Reed-Solomon `RS(2+2)` erasure coding, 5s node heartbeats, 15s failure detection, and autonomous replica recovery.
4. **AI & Predictive Analytics (`ai-service/`)**: Gemini document summarization, classification, semantic embeddings, RAG Q&A (treating document text as untrusted data), Tesseract OCR, Scikit-learn Linear Regression storage forecasting, and Isolation Forest anomaly detection.
5. **Security & Backups**: ClamAV `INSTREAM` malware scanning, DLP secret detection, append-only hash-chained audit logs, and isolated full/incremental backup vault with manifest verification & restore.

---

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and replace all `CHANGE_ME` secrets:
   ```bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Launch core stack (PostgreSQL+pgvector, Redis, Backend API, BullMQ Worker, 4 Storage Nodes, Frontend):
   ```bash
   docker compose up --build
   ```
3. Enable optional profiles as needed:
   ```bash
   docker compose --profile ai --profile security --profile monitoring --profile gateway up --build
   ```
4. Seed development accounts (`NODE_ENV=development` only):
   ```bash
   docker compose exec api-backend npm run prisma:seed
   ```

---

## Local Development & Testing (Windows / PowerShell)

### 1. Frontend
```powershell
npm install
npm run build
npm run dev
```

### 2. Backend & Distributed Tests
```powershell
cd backend
npm install
npx prisma generate
npm run build
npm test
```

### 3. Independent Storage Node Tests
```powershell
cd storage-node
npm install
npm run build
npm test
```

### 4. Python AI & Forecasting Tests
```powershell
cd ai-service
pip install -r requirements.txt
pytest
```

### 5. Run Research Benchmark Suite
```powershell
cd backend
npx tsx ../scripts/benchmark.ts
```

---

## Live Fault-Tolerance Demonstration (Docker)

1. Upload a test file through the UI or `POST /api/files/upload`.
2. Stop one storage node: `docker compose stop storage-node-1`.
3. Download the file — Synapse automatically fails over to surviving healthy replicas and verifies the SHA-256 checksum.
4. Observe automatic replica restoration in `GET /api/recovery/events` or the Fault Recovery Center UI.
5. Restart the node: `docker compose start storage-node-1` and verify reintegration reconciliation.

---

## Documentation & API Reference

- **Swagger / OpenAPI UI**: `http://localhost:5000/api/docs`
- **Architecture & Diagrams**: [docs/SYNAPSE_ARCHITECTURE.md](docs/SYNAPSE_ARCHITECTURE.md)
- **Postman Collection**: [docs/SYNAPSE_POSTMAN_COLLECTION.json](docs/SYNAPSE_POSTMAN_COLLECTION.json)
