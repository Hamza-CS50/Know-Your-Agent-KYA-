# Real-World Use Cases

KYA is designed for engineering, security, and platform teams operating autonomous AI agents across internal systems and external boundaries.

---

## 1. Zero-Trust API Gateway Enforcement

**Scenario:** An organization exposes internal CRM, billing, and data warehouse APIs to both human apps and autonomous AI agents.

**How KYA helps:**
1. Every production agent is registered, verified, and issued a short-lived Ed25519 JWS credential (`kya_cred_*`).
2. When the agent calls an internal API gateway, the gateway presents the credential ID (or raw JWS token) to `POST /api/v1/integrations/verify-agent` using an API key scoped to `credentials:verify`.
3. Only if all **6 checks pass** (issuer authenticity, signature integrity, validity window, not revoked, agent ID binding, version match) does the gateway forward the request.

**Outcome:** Instant revocation stops a misbehaving or compromised agent across every protected service without redeploying microservices.

---

## 2. Pre-Production Security Review & Governance

**Scenario:** A FinOps team builds an *Invoice Reconciliation Bot* that requests `financial_transaction` and `administrative` permissions in production.

**How KYA helps:**
1. On registration, KYA's deterministic risk engine (`v2.0.0`) automatically scores the agent as **Critical (86/100)** and triggers `criticalOverride`.
2. Structured findings link directly to the offending permissions and missing controls (`humanInTheLoop`, `sandboxedExecution`) with concrete remediation steps.
3. The Security Officer opens the **Verification Center** split-pane workspace, inspects uploaded architecture evidence and DNS TXT proof, logs an information request if artifacts are missing, and blocks approval unless compensating controls or an explicit override justification are recorded.

**Outcome:** Standardized, auditable approval gates replace ad-hoc Slack sign-offs.

---

## 3. CI/CD Runtime Drift Detection

**Scenario:** A staging analytics agent originally approved on `gemini-2.5-flash` with read-only SQL access is silently updated to invoke `shell_exec` or a different foundation model.

**How KYA helps:**
1. Deployment pipelines or runtime sidecars call `POST /api/v1/monitoring/ingest` with the observed version, model identifier, and active toolset.
2. KYA diffs the reported manifest against the registered baseline, creates severity-tagged drift alerts, automatically re-runs the deterministic risk engine, and dispatches an `HMAC-SHA256` webhook to the security team's SIEM.
3. Operators inspect the diff inside **Monitoring**, revoke superseded credentials, and require re-review before restoring access.

**Outcome:** Silent capability creep is caught immediately rather than discovered during an incident review.

---

## 4. External Partner & Customer Verification

**Scenario:** A vendor asks an enterprise customer to allow an autonomous support agent into their ticketing portal.

**How KYA helps:**
1. The vendor shares the agent's public verification link (`/verify/kya_cred_...`) or compact Ed25519 JWS token.
2. The customer verifies the credential directly—without creating an account—and confirms the domain owner, risk classification, expiration date, revocation state, and cryptographic signature against `/.well-known/jwks.json`.

**Outcome:** Third-party agent trust becomes verifiable cryptographic fact rather than a PDF questionnaire.

---

## 5. Compliance & Tamper-Evident Audit Readiness

**Scenario:** During an internal or external audit, assessors ask: *"Who approved this agent, what risk score did it have at the time, when was its credential revoked, and can you prove these logs were not altered?"*

**How KYA helps:**
- Every registration, control change, DNS check, assessment, review decision, drift event, and credential revocation writes to the organization's sequential **SHA-256 hash-chained** audit ledger.
- Auditors run **Verify Chain Integrity** (`POST /api/v1/audit/verify`) and click **Verify Reproducibility** (`POST /api/v1/assessments/:id/reproduce`) to independently verify both the historical score and log immutability.
