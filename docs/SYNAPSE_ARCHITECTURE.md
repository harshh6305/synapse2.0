# SYNAPSE — System Architecture & Technical Diagrams

## 1. System Architecture Diagram

```mermaid
flowchart TB
  User[Browser / React SPA] -->|HTTPS / WSS| Nginx[NGINX Reverse Proxy]
  Nginx --> Frontend[Frontend Static App]
  Nginx -->|/api + /socket.io| API[Express API Gateway & Storage Coordinator :5000]

  API --> Auth[Auth & RBAC Middleware]
  API --> PG[(PostgreSQL + pgvector)]
  API --> Redis[(Redis + BullMQ)]
  API --> Worker[Background Worker]
  API --> AI[Python FastAPI AI Service :8000]
  API --> ClamAV[ClamAV Daemon :3310]

  subgraph Internal_Cluster [Internal Private Storage Network]
    API -->|x-synapse-internal-secret| N1[SYN-NODE-01 :5001]
    API -->|x-synapse-internal-secret| N2[SYN-NODE-02 :5002]
    API -->|x-synapse-internal-secret| N3[SYN-NODE-03 :5003]
    API -->|x-synapse-internal-secret| N4[SYN-NODE-04 :5004]
  end

  Prom[Prometheus :9090] -->|Scrape /metrics| API
  Graf[Grafana :3000] --> Prom
```

## 2. Entity Relationship Diagram (Core Storage & Security)

```mermaid
erDiagram
  USERS ||--o{ FILES : owns
  USERS ||--o{ FOLDERS : owns
  USERS ||--o{ USER_SESSIONS : has
  ROLES ||--o{ USERS : assigns
  FILES ||--o{ FILE_VERSIONS : tracks
  FILE_VERSIONS ||--o{ FILE_CHUNK_MAPPINGS : references
  CHUNKS ||--o{ FILE_CHUNK_MAPPINGS : mapped_to
  CHUNKS ||--o{ CHUNK_REPLICAS : replicated_as
  STORAGE_NODES ||--o{ CHUNK_REPLICAS : hosts
  STORAGE_NODES ||--o{ NODE_HEARTBEATS : emits
  FILE_VERSIONS ||--o{ DOCUMENT_SEGMENTS : splits
  DOCUMENT_SEGMENTS ||--o{ DOCUMENT_EMBEDDINGS : embeds
```

## 3. Distributed File Upload Sequence

```mermaid
sequenceDiagram
  actor Client
  participant API as Coordinator API
  participant DB as PostgreSQL
  participant Hash as ConsistentHashRing
  participant Nodes as Storage Nodes (1..4)

  Client->>API: POST /api/files/upload (multipart stream)
  API->>DB: Verify Quota & Permissions
  loop For each 4 MiB Chunk
    API->>API: SHA-256 Hash -> Dedup Check -> Gzip -> AES-256-GCM
    API->>Hash: Select RF Distinct Healthy Nodes (Weighted Score)
    API->>Nodes: PUT /internal/chunks/:chunkId (atomic temp rename)
    Nodes-->>API: 201 Ack + Checksum
  end
  API->>DB: Transactional File, FileVersion & ChunkReplica Commit
  API-->>Client: 201 Created + File Metadata
```

## 4. Distributed File Download & Reconstruction Sequence

```mermaid
sequenceDiagram
  actor Client
  participant API as Coordinator API
  participant DB as PostgreSQL
  participant Nodes as Storage Nodes

  Client->>API: GET /api/files/:id/download
  API->>DB: Check Access + Quarantine Status + Ordered Chunk Mappings
  loop Bounded Concurrency (3 chunks)
    API->>Nodes: GET /internal/chunks/:chunkId (Primary -> Replica Failover)
    Nodes-->>API: Encrypted Chunk Payload
    API->>API: Decrypt AES-256-GCM -> Gunzip -> Verify SHA-256
  end
  API->>API: Verify Full-File SHA-256 Digest
  API-->>Client: Stream Reconstructed File
```

## 5. Self-Healing Fault Recovery Flowchart

```mermaid
flowchart TD
  A[Node Heartbeat Every 5s] --> B{Missed > 15s?}
  B -->|No| A
  B -->|Yes| C[Mark Node OFFLINE & Emit Socket.IO Event]
  C --> D[Query ChunkReplicas on Failed Node]
  D --> E{Surviving Healthy Replica?}
  E -->|No| F[Report Unrecoverable / Attempt Backup Restore]
  E -->|Yes| G[Select New Target Node via Load Balancer]
  G --> H[Copy Chunk & Verify SHA-256]
  H --> I[Update ChunkReplica Metadata & Emit Recovery Report]
```

## 6. Implemented vs Planned Capabilities

- **Genuinely Implemented**: Express API, Prisma PostgreSQL + pgvector schema, JWT + Refresh rotation + TOTP 2FA + RBAC, 4 independent `storage-node` HTTP services with atomic disk storage & heartbeats, 4 MiB streaming chunking, deduplication ref-counting, gzip compression, AES-256-GCM encryption, SHA-256 consistent hashing ring (128 virtual nodes), 5 load-balancing algorithms, GF(2^8) Reed-Solomon RS(2+2) erasure coding, isolated backup/verify/restore vault, FastAPI Gemini RAG + Scikit-learn Linear Regression & Isolation Forest, ClamAV `INSTREAM` scanner, Prometheus `/metrics`, Docker Compose.
- **Optional / Hardware-Dependent**: Dedicated SSD vs HDD physical storage tiers (logical directories on single laptop), live ClamAV/Gemini features require enabling optional Docker profiles and configuring `GEMINI_API_KEY`.
