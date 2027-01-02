<p align="center">
  <img src="docs/assets/kya-banner.jpg" alt="Know Your Agent (KYA)" width="100%" />
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="public/brand/kya-logo-light.svg" />
    <img src="public/brand/kya-logo-dark.svg" alt="Know Your Agent (KYA)" width="280" />
  </picture>
</p>

<h3 align="center">Verify the agent before you trust the agent.</h3>

<p align="center">
  Enterprise AI agent identity registry, deterministic risk assessment engine, Ed25519 JWS verifiable credentials,<br />
  manifest-drift monitoring, and a tamper-evident SHA-256 hash-chained audit ledger.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.0-ECEEF2?style=flat-square&labelColor=0F1115" alt="Version 2.0.0" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-4E82F0?style=flat-square&labelColor=0F1115" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-4E82F0?style=flat-square&labelColor=0F1115" alt="React 19" />
  <img src="https://img.shields.io/badge/Crypto-Ed25519%20%2F%20EdDSA-2FBE7A?style=flat-square&labelColor=0F1115" alt="Ed25519" />
  <img src="https://img.shields.io/badge/Policy%20Engine-v2.0.0-E0A23A?style=flat-square&labelColor=0F1115" alt="Policy v2.0.0" />
  <img src="https://img.shields.io/badge/license-Apache--2.0-8A93A6?style=flat-square&labelColor=0F1115" alt="Apache-2.0 License" />
</p>

<p align="center">
  <a href="#the-problem">The Problem</a> ·
  <a href="#key-capabilities">Capabilities</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#use-cases">Use Cases</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture Docs</a> ·
  <a href="docs/API.md">API Reference</a> ·
  <a href="BRAND.md">Brand Kit</a>
</p>

---

## The Problem

Autonomous AI agents are moving from read-only chatbots into systems with real operational authority—querying production databases, calling external APIs, modifying tickets, executing code, and initiating financial workflows.

Yet most organizations still lack basic identity infrastructure for these agents:

- **No accountable identity** — Who owns this agent, which domain operates it, and which model/version is deployed?
- **No reproducible risk baseline** — Are permissions least-privilege, or does the agent combine dangerous scopes without human-in-the-loop guardrails?
- **No cryptographic proof** — How does an API gateway or partner service verify that an incoming agent is authorized and unrevoked before granting access?
- **No drift detection or audit chain** — Did an agent silently swap its model, expand its toolset, or bypass review without leaving an immutable record?

**Know Your Agent (KYA)** applies the discipline of *Know Your Customer (KYC)*, PKI, and enterprise security governance to autonomous software agents.

---

## Key Capabilities

| Module | What It Does |
| --- | --- |
| **Agent Identity Registry** | Tenant-isolated inventory with unique `kya_agent_*` identifiers, owner attribution, runtime model/framework metadata, immutable version snapshots with SHA-256 config hashes, search, filtering, sorting, and pagination. |
| **Ownership & Evidence** | Live **DNS TXT** challenge generation & verification (`_kya-verify.<domain>`), reviewer manual attestation, and allowlisted evidence uploads (PDF/TXT/MD/JSON/PNG/JPEG, ≤2 MB) stored in a confined directory with SHA-256 digests. |
| **Deterministic Risk Engine (`v2.0.0`)** | Reproducible 7-dimension weighted risk scoring (0–100) with structured findings containing severity, concrete evidence references, impact, explanation, remediation, and `criticalOverride` approval locks. Includes one-click reproducibility verification. |
| **Split-Pane Verification Center** | Dedicated reviewer workspace pairing a filterable queue rail with full dossier inspection (identity gates, evidence downloads, risk findings, policy checks), audit-logged information requests, and RBAC-gated decisions (`verified`, `verified_with_restrictions`, `rejected`). |
| **Ed25519 Verifiable Credentials** | Issues compact `EdDSA` (`typ: "kya+vc"`) JWS credentials backed by managed signing keys and public JWKS (`/.well-known/jwks.json`). Supports live **6-point verification** by credential ID or raw JWS token, plus permanent revocation with audit trail. |
| **Public Verifier** | Unauthenticated verification portal (`/verify` and `/verify/:credentialId`) for external relying parties to inspect signature integrity, issuer authenticity, expiration, revocation status, agent binding, and credential version. |
| **Manifest-Drift Monitoring** | Programmatic ingestion endpoint (`POST /api/v1/monitoring/ingest`) comparing observed runtime version, model identifier, and tools against the registered baseline—automatically recording drift alerts and triggering reassessment. |
| **Tamper-Evident Audit Center** | Monotonic per-organization **SHA-256 hash-chained** audit ledger with searchable history, slide-over forensic event inspection (`correlationId`, `prevHash`, `recordHash`, state transitions), and one-click integrity verification. |
| **Developer Portal** | Scoped API key management (hashed at rest, one-time plaintext reveal), OpenAPI 3.1 contract, inline API reference & error codes, SSRF-protected HMAC-SHA256 webhooks with delivery logs, and Ed25519 key rotation. |
| **Isolated Advisory AI** | Optional Gemini qualitative analysis (`POST /api/v1/agents/:id/ai-analysis`) that is strictly isolated and **never modifies or overrides** deterministic risk scores or authorization decisions. |

### Deterministic Risk Engine Weights (`v2.0.0`)

Every risk assessment computes a canonical `scoringConfigHash` so any historical score can be independently reproduced from recorded inputs:

| Dimension | Weight | Evaluates |
| --- | :---: | --- |
| Identity & Ownership | `20%` | Owner identity verification, domain TXT proof, attestation method |
| Permissions | `20%` | Least-privilege scope hygiene (`read_only` → `administrative` / `financial_transaction`) |
| Capabilities | `15%` | Autonomous tool power (`memory` → `code_execution` / `financial_operations`) |
| Data Access | `15%` | Highest declared sensitivity tier (`public`, `internal`, `confidential`, `regulated`) |
| Configuration | `15%` | MFA, rate limits, sandboxing, human-in-the-loop, prompt-injection guards |
| Operational Controls | `10%` | Runtime telemetry, audit logging, rollback capability |
| Supply Chain | `5%` | Signed dependencies and dependency provenance |

---

## Architecture

KYA is built as a **modular monolith** in TypeScript with a strict separation between the React operations console and the server-authoritative Express API backed by relational SQLite (`node:sqlite`, WAL mode, foreign keys enforced, atomic transactions).

```mermaid
flowchart LR
  subgraph Client["Frontend Console (React 19 + Vite + Tailwind v4)"]
    UI["Operations Console\nOverview · Registry · Verification\nCredentials · Monitoring · Audit\nDeveloper Portal · Settings"]
    PUB["Public Surfaces\nLanding · Sign In / Register\nPublic 6-Point Verifier"]
  end

  subgraph Server["Trust API Modular Monolith (Express + TypeScript)"]
    MW["Security Middleware\nHelmet · Rate Limit · CSRF · RBAC\nRequest Correlation ID"]
    MOD["Domain Modules (12)\nauth · organizations · agents\nownership · risk · assessments\ncredentials · keys · monitoring\naudit · developers · seed"]
    CORE["Core Services\ncrypto (Ed25519 / scrypt / AES-GCM)\nvalidation (Zod) · ssrf · logger"]
  end

  subgraph Storage["Persistent State & External Checks"]
    DB[("SQLite (WAL)\n20 Domain Tables\nForeign Keys ON")]
    FS["Confined Evidence Store\n(./uploads, UUID names)"]
    DNS["Live DNS TXT\n(_kya-verify.*)"]
    WH["HMAC Webhooks\n(SSRF-guarded)"]
    AI["Optional Gemini\nAdvisory Analysis"]
  end

  UI -->|"HttpOnly Cookie + CSRF / Bearer"| MW
  PUB -->|"Public Rate-Limited GET/POST"| MW
  MW --> MOD
  MOD --> CORE
  MOD --> DB
  MOD --> FS
  MOD -.-> DNS
  MOD -.-> WH
  MOD -.-> AI
```

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for sequence diagrams, database schema overview, and module boundaries.

---

## Use Cases

1. **Zero-Trust API Gateway Enforcement** — Gate internal REST/GraphQL/MCP endpoints by calling `POST /api/v1/integrations/verify-agent` with a scoped `X-API-Key` to confirm an agent's Ed25519 credential is valid, unrevoked, and matches the expected version.
2. **Enterprise AI Governance & Pre-Production Sign-Off** — Require security officers to inspect uploaded model cards, DNS ownership proof, and deterministic risk findings before promoting an agent to `production`.
3. **High-Risk & Regulated Workflow Safeguards** — Automatically apply `criticalOverride` locks whenever an agent combines sensitive permissions (e.g., `financial_transaction` or `administrative`) without sandboxing or human-in-the-loop controls.
4. **Runtime Drift Detection** — Report observed production manifests from CI/CD pipelines or agent runners to detect unapproved model swaps or newly added tools and immediately trigger reassessment.
5. **External Partner & Customer Verification** — Share a `/verify/<credentialId>` link or raw JWS token so external teams can independently verify an agent's identity and cryptographic signature against `/.well-known/jwks.json`.

See **[docs/USE_CASES.md](docs/USE_CASES.md)** for detailed integration flows and role matrices.

---

## Security & Trust Model

- **Server-authoritative enforcement** — All RBAC checks (`owner`, `admin`, `security_officer`, `developer`, `integrator`, `viewer`), tenant isolation filters, and risk override locks are enforced strictly on the server.
- **Strong authentication** — Passwords hashed with Node `scryptSync` + per-user random salt and constant-time comparison; session tokens hashed with SHA-256 in the database and delivered via `HttpOnly` cookies (with `SameSite=None; Secure; Partitioned` over HTTPS) plus CSRF verification (`X-Requested-With: KYA-Web` / `Origin`).
- **Cryptographic signing keys** — Ed25519 private keys never leave server memory or encrypted storage (`AES-256-GCM` when `KYA_KEY_ENCRYPTION_SECRET` is configured). Public keys are served via `/.well-known/jwks.json`.
- **SSRF-guarded webhooks** — Webhook registration blocks loopback, RFC1918 private ranges, cloud metadata endpoints, and (in production) plaintext HTTP, signing deliveries with `HMAC-SHA256` (`X-KYA-Signature`).
- **Safe evidence handling** — MIME allowlist, 2 MB cap, UUID filenames, path-confinement validation, SHA-256 digests, and `X-Content-Type-Options: nosniff` downloads.
- **Security headers & rate limiting** — `helmet`, strict CORS handling, and dedicated rate limiters on auth, public verification, AI analysis, and console routes.

See **[SECURITY.md](SECURITY.md)** for threat model details and responsible disclosure.

---

## Quick Start

### Prerequisites

- **Node.js 22.13+** (required for built-in `node:sqlite`)
- **npm** or **bun**

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Review `.env` (for local development, sensible defaults work out of the box—no external database or API key is required to run the full core product).

### 3. Start development server

```bash
npm run dev
```

Open `http://localhost:3000`, click **Create Workspace** to provision an isolated organization, and optionally click **Load Sample Scenarios** from the empty overview state to explore 3 realistic agents, Ed25519 credentials (active & revoked), drift alerts, and a verified hash-chained audit ledger.

### 4. Build, lint, and test

```bash
# Type-check TypeScript
npm run lint

# Build production frontend bundle
npm run build

# Run unit + full-stack integration test suite (13 tests)
npm test

# Start production server
npm start
```

### 5. Run with Docker

```bash
cp .env.example .env
docker compose up -d --build
```

SQLite data (`/app/data`) and uploaded evidence (`/app/uploads`) persist in named Docker volumes. The container runs as a non-root user and includes a built-in `/api/v1/health` healthcheck.

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | :---: | --- | --- |
| `PORT` | No | `3000` | HTTP server port |
| `APP_URL` | No | — | Public deployment base URL (used to derive default `KYA_ISSUER_ID`) |
| `KYA_ISSUER_ID` | No | `APP_URL` or `https://kya-trust.local` | Canonical `iss` claim embedded in Ed25519 credentials |
| `KYA_KEY_ENCRYPTION_SECRET` | Prod recommended | — | Secret (16+ chars, recommend 32+) enabling AES-256-GCM encryption of Ed25519 private keys at rest |
| `KYA_DB_PATH` | No | `./data/kya.db` | SQLite database file path |
| `KYA_UPLOAD_DIR` | No | `./uploads` | Confined directory for uploaded evidence artifacts |
| `KYA_CORS_ORIGINS` | No | `""` | Comma-separated allowed CORS origins |
| `GEMINI_API_KEY` | No | — | Optional API key enabling non-authoritative Gemini advisory analysis |

---

## Repository Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/       # Bug report, feature request & issue chooser config
│   ├── workflows/ci.yml      # Typecheck, test & build CI workflow
│   ├── CODEOWNERS            # Security-critical path ownership template
│   ├── dependabot.yml        # Weekly npm & GitHub Actions dependency updates
│   └── pull_request_template.md
├── docs/
│   ├── assets/kya-banner.jpg # README banner image
│   ├── ARCHITECTURE.md       # System design, sequence diagrams, 20-table schema
│   ├── API.md                # Full REST API reference, scopes, error codes
│   └── USE_CASES.md          # Enterprise scenarios & gateway integration patterns
├── public/brand/             # Vector logos (dark, light) & SVG favicon mark
├── server/
│   ├── core/                 # crypto, errors, logger, ssrf, validation
│   ├── db/                   # SQLite connection & versioned migrations
│   ├── middleware/           # auth/RBAC/CSRF, rate limiting, request context
│   ├── modules/              # 12 cohesive domain modules (agents, risk, credentials, audit...)
│   ├── routes/apiRouter.ts   # REST API v1 + OpenAPI 3.1 + /.well-known/jwks.json
│   └── tests/                # Unit & integration test suites (node:test)
├── src/
│   ├── api/                  # Fetch client, React Query hooks, shared TypeScript types
│   ├── components/
│   │   ├── layout/AppShell.tsx
│   │   ├── ui/               # Reusable design-system primitives (zero-pill discipline)
│   │   └── ErrorBoundary.tsx
│   ├── features/             # Modular feature pages (dashboard, agents/sections/*,
│   │                         # verification, credentials, monitoring, audit, developers,
│   │                         # settings, auth, public)
│   ├── lib/format.ts         # Formatting helpers
│   ├── App.tsx               # Client router & query provider
│   └── index.css             # Carbon-obsidian design tokens & Tailwind v4 setup
├── Dockerfile                # Multi-stage Node 22 production image
├── docker-compose.yml        # Single-command deployment with persistent volumes
├── .dockerignore
├── .editorconfig
├── .nvmrc                    # Node.js 22 LTS
├── BRAND.md                  # Visual identity, colors, typography & logo usage
├── CHANGELOG.md              # Release history (Keep a Changelog)
├── CONTRIBUTING.md           # Contribution workflow & engineering standards
├── SECURITY.md               # Security model & vulnerability reporting
├── SUPPORT.md                # Documentation & support guide
├── CODE_OF_CONDUCT.md        # Community standards
└── LICENSE                   # Apache License 2.0
```

---

## API Quick Peek

Verify an agent credential from your API gateway or service:

```bash
curl -X POST "http://localhost:3000/api/v1/integrations/verify-agent" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: kya_live_xxxxxxxxxxxxxxxx" \
  -d '{
    "credentialId": "kya_cred_EXAMPLE123",
    "expectedVersion": 1
  }'
```

Inspect live machine-readable contracts at:
- `GET /api/v1/openapi.json` — OpenAPI 3.1 specification
- `GET /.well-known/jwks.json` — Public Ed25519 signing keyset (JWKS)
- `GET /api/v1/health` — Service health & capability status

Full endpoint reference: **[docs/API.md](docs/API.md)**.

---

## Current Scope & Roadmap Notes

- **Embedded SQLite by default** — Uses Node's built-in `node:sqlite` (`WAL` mode) for zero-config single-node deployment and testing. Multi-instance horizontal deployments should migrate the storage adapter to PostgreSQL and object storage for evidence artifacts.
- **Verification "Request More Info" workflow** — Currently logs a persisted `INFO_REQUESTED:` reassessment record into the audit trail and assessment history rather than transitioning the agent to a dedicated `needs_info` enum state.
- **Advisory AI isolation** — Gemini qualitative analysis is optional and strictly non-authoritative; deterministic policy scoring (`v2.0.0`) always governs risk classification and credential issuance gates.

---

## Governance & Documentation

| Document | Purpose |
| --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Modular monolith design, sequence diagrams, 20-table schema |
| [`docs/API.md`](docs/API.md) | Complete REST API reference, scopes, RBAC matrix, error codes |
| [`docs/USE_CASES.md`](docs/USE_CASES.md) | Enterprise deployment and gateway enforcement patterns |
| [`BRAND.md`](BRAND.md) | Visual identity, tokens, typography, and SVG logo usage |
| [`CHANGELOG.md`](CHANGELOG.md) | Release notes and version history |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Local setup, engineering standards, and PR checklist |
| [`SECURITY.md`](SECURITY.md) | Private vulnerability reporting & production hardening checklist |
| [`SUPPORT.md`](SUPPORT.md) | Help resources and issue routing |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | Community standards |

---

## License

Licensed under the **[Apache License 2.0](LICENSE)**.
