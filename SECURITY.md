# Security Policy

Security is foundational to **Know Your Agent (KYA)**. We appreciate responsible disclosure from security researchers and operators.

---

## Supported Versions

| Version | Supported |
| --- | --- |
| `2.0.x` | Yes |
| `< 2.0` | No (legacy prototype) |

---

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Instead, please use GitHub's **Private Vulnerability Reporting** feature on this repository (*Security → Advisories → Report a vulnerability*) or contact the repository maintainers directly with:

- A clear summary of the issue and affected component/endpoint.
- Steps to reproduce or a minimal proof of concept.
- Potential impact (e.g., tenant isolation bypass, RBAC bypass, SSRF, key exposure, audit chain tampering).

We aim to acknowledge reports within **48 hours** and coordinate remediation before public disclosure.

---

## Security Architecture Summary

- **Authentication:** `scryptSync` password hashing with per-user random salt and timing-safe comparison; hashed server-side session tokens stored in SQLite; `HttpOnly` cookies with `SameSite=None; Secure; Partitioned` over HTTPS and CSRF header/origin checks.
- **Authorization:** Server-side RBAC (`owner`, `admin`, `security_officer`, `developer`, `integrator`, `viewer`) and explicit `organization_id` scoping on every tenant query.
- **Cryptography:** Real Ed25519 (`EdDSA`) JWS credential signing via managed keys. Set `KYA_KEY_ENCRYPTION_SECRET` (32+ random characters) in production to wrap private keys at rest with `AES-256-GCM`.
- **Network & File Safety:** SSRF protection on webhook registration and delivery (blocking loopback, RFC1918 private IPs, and cloud metadata endpoints), HMAC-SHA256 webhook signatures, allowlisted evidence uploads (≤2 MB) saved under UUID filenames inside `KYA_UPLOAD_DIR` with SHA-256 checksums and `nosniff` download headers.
- **Auditability:** Append-only monotonic SHA-256 hash-chained audit ledger per organization (`POST /api/v1/audit/verify`).

---

## Production Hardening Checklist

- [ ] Set `NODE_ENV=production` and terminate TLS at your reverse proxy.
- [ ] Set a strong random `KYA_KEY_ENCRYPTION_SECRET` (32+ chars) and store it in a secrets manager.
- [ ] Configure `KYA_ISSUER_ID` to your canonical HTTPS origin.
- [ ] Restrict `KYA_CORS_ORIGINS` if serving cross-origin clients.
- [ ] Back up `KYA_DB_PATH` and `KYA_UPLOAD_DIR` regularly (or migrate the storage layer to managed PostgreSQL + object storage for multi-instance HA).
