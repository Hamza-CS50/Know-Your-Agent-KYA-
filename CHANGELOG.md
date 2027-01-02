# Changelog

All notable changes to **Know Your Agent (KYA)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-31

### Added
- **Server-authoritative Trust API modular monolith** built on Express, TypeScript, Zod, and `node:sqlite` (`WAL` mode, foreign keys enforced, atomic transactions, 20 domain tables with versioned migrations).
- **Real cryptographic identity & credentials**: Ed25519 (`EdDSA`, `typ: "kya+vc"`) JWS signing, public `/.well-known/jwks.json`, optional AES-256-GCM signing-key wrapping at rest, key rotation, and live 6-point verification.
- **Deterministic Risk Engine `v2.0.0`**: 7-dimension weighted risk scoring (`identity`, `permissions`, `capabilities`, `dataAccess`, `configuration`, `operationalControls`, `supplyChain`) with canonical `scoringConfigHash`, structured evidence-linked findings, `criticalOverride` locks, and reproducibility verification.
- **Security & governance foundation**: `scryptSync` password hashing, `HttpOnly` session cookies with CSRF verification, tenant isolation across all queries, RBAC (`owner`, `admin`, `security_officer`, `developer`, `integrator`, `viewer`), SSRF-guarded HMAC-SHA256 webhooks with delivery logs, rate limiting, and confined evidence uploads (≤2 MB, SHA-256 checksummed).
- **Tamper-evident audit ledger**: Monotonic per-organization SHA-256 hash-chained audit events with one-click chain integrity verification (`POST /api/v1/audit/verify`).
- **Manifest-drift monitoring**: `POST /api/v1/monitoring/ingest` comparing runtime version, model, and tools against baseline with automatic reassessment.
- **Redesigned operations console**: Carbon-obsidian enterprise UI with fixed left-rail shell, Trust Overview with Verification Pipeline, high-density Agent Registry, 9-section modular Agent Detail view, split-pane Verification Center, Credentials Vault drawer, Audit Center forensic drawer, Developer Portal (API keys, API reference, error codes, webhooks, JWKS), and Public 6-Point Verifier.
- **GitHub delivery & CI package**: `README.md`, `BRAND.md`, `docs/` (`ARCHITECTURE.md`, `API.md`, `USE_CASES.md`), `LICENSE` (Apache-2.0), `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `Dockerfile`, `docker-compose.yml`, `.editorconfig`, `.nvmrc`, Dependabot, and GitHub Actions CI.
- **Automated tests**: 13 passing unit and integration tests via `node:test`.
