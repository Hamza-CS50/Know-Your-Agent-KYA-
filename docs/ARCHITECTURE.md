# Architecture Overview

Know Your Agent (KYA) is structured as a **modular monolith** written in TypeScript end-to-end. In development, `server.ts` serves both the Express Trust API and the Vite middleware on port `3000`. In production, `server.ts` serves the compiled static React SPA alongside the API.

---

## Architectural Principles

1. **Server-authoritative trust decisions** — The frontend never computes authoritative risk scores, verifies signatures on its own, or enforces authorization. Every protected write and verification runs on the server inside validated domain services.
2. **Clear domain boundaries** — Express route handlers in `server/routes/apiRouter.ts` validate inputs with Zod, attach request context, enforce middleware auth/RBAC, and delegate to cohesive services under `server/modules/*`.
3. **Tenant isolation by default** — Every organization-owned SQL query explicitly scopes by `organization_id` derived from the verified server session or scoped API key.
4. **Deterministic, reproducible security scoring** — The risk engine (`server/modules/risk/riskEngine.ts`) is a pure function with a canonical `scoringConfigHash` so any past assessment can be reproduced byte-for-byte from its recorded inputs.
5. **Cryptographic integrity** — Credentials are real Ed25519 JWS envelopes verified against live JWKS keys. Audit logs form a monotonic SHA-256 hash chain per organization.

---

## Backend Module Map (`server/`)

```text
server/
├── app.ts                       # Express wiring, Helmet, CORS, error handler, static SPA fallback
├── config.ts                    # Environment configuration loader
├── core/
│   ├── crypto.ts                # scryptSync, SHA-256, Ed25519 JWS sign/verify, AES-256-GCM wrap, canonical JSON
│   ├── errors.ts                # Structured HttpError factory & error codes
│   ├── logger.ts                # Structured JSON logger
│   ├── ssrf.ts                  # Webhook destination validation (blocks loopback/RFC1918/metadata)
│   └── validation.ts            # Shared Zod schemas & pagination helpers
├── db/
│   ├── database.ts              # node:sqlite wrapper (WAL, foreign_keys=ON, transaction helper)
│   └── migrations.ts            # Versioned DDL migrations (20 domain tables)
├── middleware/
│   ├── auth.ts                  # Session cookie / Bearer / API key auth, CSRF & RBAC guards
│   ├── rateLimit.ts             # Per-route express-rate-limit policies
│   └── requestContext.ts        # Correlation ID injection
├── modules/
│   ├── agents/                  # Registry CRUD, capabilities, permissions, version snapshots
│   ├── assessments/             # Assessment persistence, reproducibility check, review decisions, AI advisory
│   ├── audit/                   # Append-only SHA-256 hash-chained ledger & integrity verifier
│   ├── auth/                    # Register, login, logout, member provisioning, role updates
│   ├── credentials/             # Policy-gated Ed25519 issuance, 6-point verification, revocation
│   ├── developers/              # Scoped API keys, SSRF-safe webhooks, HMAC delivery logs
│   ├── keys/                    # Managed Ed25519 key lifecycle, JWKS publishing, rotation
│   ├── monitoring/              # Manifest baseline diffing, drift event persistence, auto-reassessment
│   ├── organizations/           # Tenant details, policy thresholds, SQL-aggregated dashboard stats
│   ├── ownership/               # DNS TXT challenge creation/lookup, manual approval, confined file uploads
│   ├── risk/                    # Pure deterministic v2.0.0 risk engine
│   └── seed/                    # Explicit reviewer-triggered sample workspace scenarios
├── routes/apiRouter.ts          # REST API v1, OpenAPI 3.1 spec, /.well-known/jwks.json
└── tests/
    ├── unit.test.ts             # Crypto, SSRF, and deterministic risk engine unit tests
    └── kya.integration.test.ts  # End-to-end API, tenant isolation, RBAC, Ed25519, audit chain tests
```

---

## Core Sequence Flows

### 1. Credential Issuance & 6-Point Public Verification

```mermaid
sequenceDiagram
  participant R as Reviewer
  participant API as Trust API
  participant KS as KeyService (Ed25519)
  participant DB as SQLite
  participant A as AuditService
  participant RP as Relying Party / Verifier

  R->>API: POST /api/v1/credentials (verified agent)
  API->>DB: Verify agent status, policy gates & criticalOverride
  API->>KS: Sign canonical payload (EdDSA, typ: kya+vc)
  KS-->>API: Compact JWS token + kid
  API->>DB: Persist credential record & canonical SHA-256 hash
  API->>A: Append credential.issued (hash-chained)
  API-->>R: 201 Created (credential + JWS)

  RP->>API: GET /api/v1/public/credentials/:id (or POST verify-jws)
  API->>KS: Resolve public JWK by kid
  API->>DB: Check revocation state & agent binding
  API-->>RP: 6-point verdict (trusted, checks, failureReasons)
```

### 2. Runtime Manifest Drift Detection

```mermaid
sequenceDiagram
  participant GW as Runtime / CI Runner
  participant API as Trust API
  participant MON as MonitoringService
  participant RE as RiskEngine v2.0.0
  participant WH as HMAC Webhook
  participant A as AuditService

  GW->>API: POST /api/v1/monitoring/ingest (X-API-Key: monitoring:write)
  API->>MON: Diff reported version, model & tools vs baseline
  alt Drift detected
    MON->>RE: Re-evaluate risk deterministically
    MON->>A: Append monitoring.drift_detected + risk.assessed
    MON-->>WH: Dispatch signed HMAC-SHA256 webhook event
  end
  API-->>GW: { driftDetected, eventsCreated, reassessmentId }
```

### 3. Tamper-Evident Audit Chain Verification

Each row in `audit_events` computes:

```text
recordHash = SHA-256(canonicalJson({
  seq, organizationId, agentId, actorId, eventType,
  previousState, newState, evidenceRef, correlationId, prevHash, createdAt
}))
```

Calling `POST /api/v1/audit/verify` replays every record for the caller's organization in ascending `seq` order, checking both linkage (`row.prevHash === expectedPrevHash`) and recomputed digest (`row.recordHash === recomputedHash`). Any deleted, inserted, or altered row immediately fails verification with `brokenAtSeq`.

---

## Database Schema (20 Domain Tables)

| Domain | Tables |
| --- | --- |
| Identity & Tenancy | `organizations`, `users`, `organization_members`, `sessions` |
| Cryptography | `signing_keys`, `credentials` |
| Agent Inventory | `agents`, `agent_capabilities`, `agent_permissions`, `agent_versions` |
| Verification | `ownership_challenges`, `evidence_objects` |
| Risk & Reviews | `risk_assessments`, `risk_findings`, `ai_analyses` |
| Operations | `monitoring_events`, `audit_events` |
| Integrations | `api_keys`, `webhooks`, `webhook_deliveries` |

Migrations are tracked in `schema_migrations` and execute automatically on server startup inside atomic transactions.

---

## Frontend Architecture (`src/`)

The React 19 + TypeScript + Tailwind CSS v4 frontend uses TanStack Query for server state and React Hook Form + Zod for validated workflows:

- **Design system primitives** (`src/components/ui/`): `Button`, `BrandMark`, `StatusIndicators`, `Surface`, `DataTable`, `CodeBlock`, `Overlay` (`Drawer` & `Modal`).
- **Layout shell** (`src/components/layout/AppShell.tsx`): Fixed 236px left rail on desktop, responsive drawer on mobile, slim breadcrumb top bar.
- **Modular feature pages** (`src/features/`):
  - `dashboard/` — KPI strip, Verification Pipeline, Risk Distribution, Registration Activity, Credential Status, Review Queue, Recent Security Events.
  - `agents/` — High-density Registry, 3-step Register workflow, and `AgentDetailPage` split into **9 dedicated sections** (`Identity`, `Ownership`, `Capabilities`, `Permissions`, `Evidence`, `RiskAssessment`, `Credentials`, `Monitoring`, `AuditHistory`).
  - `verification/` — Split-pane reviewer workspace with evidence download, findings evaluation, audit-logged information request notes, and RBAC decision controls.
  - `credentials/` — Vault table, slide-over JWS inspector, permanent revocation modal.
  - `monitoring/` — Telemetry ingestion & drift event triage.
  - `audit/` — Searchable ledger, forensic drawer, one-click chain verification.
  - `developers/` — API keys, inline API reference & error codes, webhooks + delivery logs, JWKS keyset rotation.
  - `settings/` — Policy thresholds & RBAC member administration.
  - `public/` — Landing page with live credential lookup, Login/Register, Public 6-Point Verifier.
