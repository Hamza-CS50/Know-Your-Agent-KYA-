# Trust API Reference (`v1`)

Machine-readable specifications are served live by the running server:
- **OpenAPI 3.1:** `GET /api/v1/openapi.json`
- **Public JWKS:** `GET /.well-known/jwks.json`
- **Health check:** `GET /api/v1/health`

---

## Authentication

| Mechanism | Header / Cookie | Intended Caller |
| --- | --- | --- |
| **Session Cookie** | `kya_session` (`HttpOnly`, CSRF header `X-Requested-With: KYA-Web`) | Web console |
| **Bearer Session Token** | `Authorization: Bearer <token>` | CLI / API clients after login |
| **Scoped API Key** | `X-API-Key: kya_live_<secret>` | Gateways, CI/CD, agent runners |

### RBAC Roles

| Role | Capabilities |
| --- | --- |
| `owner` / `admin` | Full organization control: policy settings, team roles, API keys, webhooks, key rotation, delete agents, review & issue/revoke credentials |
| `security_officer` | Review queue decisions, critical override justifications, manual ownership approvals, credential issuance & revocation, load samples |
| `developer` | Register/update agents, capabilities, permissions, DNS challenges, evidence uploads, monitoring ingest & ack, run assessments |
| `integrator` | Read-only console access plus scoped integration API keys |
| `viewer` | Read-only access across organization dashboards, registry, credentials, monitoring, and audit logs |

---

## Endpoints

### Public & Discovery

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/.well-known/jwks.json` | Public Ed25519 JWK set (`Cache-Control: public, max-age=300`) |
| `GET` | `/api/v1/health` | Service status, version, issuer ID, AI advisory availability |
| `GET` | `/api/v1/openapi.json` | OpenAPI 3.1 contract |
| `GET` | `/api/v1/public/stats` | Non-PII aggregate counts (agents, active credentials, audit events) |
| `GET` | `/api/v1/public/credentials/:id` | Lookup credential + live 6-point verification |
| `POST` | `/api/v1/integrations/verify-jws` | Public 6-point verification of a raw submitted Ed25519 JWS token |

### Authentication

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Create organization, owner user, and session |
| `POST` | `/api/v1/auth/login` | Authenticate with email and password |
| `POST` | `/api/v1/auth/logout` | Revoke active session and clear cookie |
| `GET` | `/api/v1/auth/me` | Fetch authenticated user and organization |

### Integration (Scoped API Key or Session)

| Method | Path | Scope | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/integrations/verify-agent` | `credentials:verify` | Server-side 6-point credential verification with optional `expectedAgentId` and `expectedVersion` |
| `POST` | `/api/v1/monitoring/ingest` | `monitoring:write` | Submit runtime manifest telemetry and trigger reassessment on drift |

### Organization & Dashboard

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/dashboard` | Auth | SQL-aggregated KPIs, trends, risk buckets, findings, recent activity |
| `GET` | `/api/v1/organization` | Auth | Organization settings & member list |
| `PATCH` | `/api/v1/organization/policy` | Admin | Update name, domain, risk thresholds, default TTL |
| `POST` | `/api/v1/organization/members` | Admin | Add team member |
| `PATCH` | `/api/v1/organization/members/:userId` | Admin | Update member role |
| `POST` | `/api/v1/organization/load-samples` | Reviewer | Populate 3 sample agents with real credentials, drift, and audit records |

### Agents, Ownership & Evidence

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/agents` | Auth | Paginated, searchable, sortable, filterable agent list |
| `POST` | `/api/v1/agents` | Writer | Register agent, snapshot v1 config hash, run risk engine v2.0.0 |
| `GET` | `/api/v1/agents/:id` | Auth | Full agent detail with capabilities, permissions, versions, assessments |
| `PATCH` | `/api/v1/agents/:id` | Writer | Update metadata or controls and trigger reassessment |
| `DELETE` | `/api/v1/agents/:id` | Admin | Delete agent record |
| `POST` / `DELETE` | `/api/v1/agents/:id/capabilities[/:capId]` | Writer | Add or remove declared capability |
| `POST` / `DELETE` | `/api/v1/agents/:id/permissions[/:permId]` | Writer | Add or remove permission scope |
| `GET` | `/api/v1/agents/:id/ownership` | Auth | List DNS challenges and uploaded evidence objects |
| `POST` | `/api/v1/agents/:id/ownership/challenges` | Writer | Generate `_kya-verify` DNS TXT challenge |
| `POST` | `/api/v1/ownership/challenges/:challengeId/verify` | Writer | Execute live Node DNS TXT lookup |
| `POST` | `/api/v1/agents/:id/ownership/manual-approve` | Reviewer | Record documented manual ownership approval |
| `POST` | `/api/v1/agents/:id/evidence` | Writer | Upload allowlisted artifact (base64, max 2 MB, SHA-256 checksummed) |
| `GET` | `/api/v1/evidence/:evidenceId/download` | Auth | Authenticated download with `nosniff` header |

### Risk Assessments & Review Center

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/reviews/queue` | Auth | List agents pending review or reassessment |
| `POST` | `/api/v1/agents/:id/assessments` | Writer | Re-run deterministic v2.0.0 risk engine (optionally with `reason` audit note) |
| `POST` | `/api/v1/assessments/:assessmentId/reproduce` | Auth | Replay assessment from stored inputs to prove reproducibility |
| `POST` | `/api/v1/agents/:id/review` | Reviewer | Submit `verified`, `verified_with_restrictions`, or `rejected` decision |
| `POST` | `/api/v1/agents/:id/ai-analysis` | Writer | Run optional isolated Gemini advisory analysis |

### Credentials, Monitoring, Audit & Developers

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/credentials` | Auth | Paginated credential list |
| `POST` | `/api/v1/credentials` | Reviewer | Issue policy-gated Ed25519 JWS credential |
| `GET` | `/api/v1/credentials/:id` | Auth | Fetch full credential record & signed payload |
| `POST` | `/api/v1/credentials/:id/revoke` | Reviewer | Permanently revoke credential |
| `GET` | `/api/v1/monitoring/events` | Auth | Paginated drift monitoring events |
| `POST` | `/api/v1/monitoring/events/:eventId/acknowledge` | Writer | Acknowledge open monitoring alert |
| `GET` | `/api/v1/audit/events` | Auth | Searchable paginated hash-chained audit ledger |
| `POST` | `/api/v1/audit/verify` | Auth | Cryptographically verify sequential chain integrity |
| `GET` / `POST` | `/api/v1/developer/api-keys` | Auth / Admin | List or create scoped API keys (plaintext returned once) |
| `POST` | `/api/v1/developer/api-keys/:keyId/revoke` | Admin | Revoke API key |
| `GET` / `POST` | `/api/v1/developer/webhooks` | Auth / Admin | List (with delivery logs) or create SSRF-safe HMAC webhooks |
| `PATCH` / `DELETE` | `/api/v1/developer/webhooks/:webhookId` | Admin | Pause/resume or delete webhook |
| `POST` | `/api/v1/developer/webhooks/:webhookId/ping` | Admin | Send signed test ping |
| `GET` | `/api/v1/developer/keys` | Auth | Public Ed25519 JWKS metadata |
| `POST` | `/api/v1/developer/keys/rotate` | Admin | Rotate active Ed25519 signing key |

---

## Error Contract

All non-2xx API responses share a structured JSON envelope with correlation tracing:

```json
{
  "error": {
    "code": "POLICY_VIOLATION",
    "message": "Critical risk agents require documented overrideReason before approval.",
    "correlationId": "req_0193..."
  }
}
```

| HTTP | Code | Meaning |
| --- | --- | --- |
| `400` | `BAD_REQUEST` | Validation failure or malformed input |
| `401` | `UNAUTHORIZED` | Missing, invalid, or revoked session or API key |
| `403` | `FORBIDDEN` | Insufficient role or missing API key scope |
| `404` | `NOT_FOUND` | Resource missing inside caller tenant |
| `409` | `CONFLICT` | Duplicate email or invalid state conflict |
| `422` | `POLICY_VIOLATION` | Blocked by risk threshold, override gate, or SSRF guard |
| `429` | `RATE_LIMITED` | Endpoint rate limit exceeded |
| `503` | `SERVICE_UNAVAILABLE` | Optional upstream service (e.g. Gemini) not configured |
