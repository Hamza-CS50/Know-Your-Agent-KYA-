# Contributing to Know Your Agent (KYA)

Thank you for helping improve KYA. Contributions across backend security, deterministic risk scoring, API ergonomics, frontend clarity, and documentation are welcome.

---

## Local Development

1. **Install prerequisites:** Node.js `22.13+` (required for `node:sqlite`) and `npm`.
2. **Fork and install:**
   ```bash
   npm install
   cp .env.example .env
   ```
3. **Start the app:**
   ```bash
   npm run dev
   ```
   Opens both the Express Trust API and React console at `http://localhost:3000`.

---

## Engineering Conventions

- **Server-authoritative logic:** Keep risk scoring, RBAC, tenant isolation, signature checks, and policy gates inside `server/modules/*`. Route handlers in `server/routes/apiRouter.ts` should remain thin (validate → authorize → call service → return JSON).
- **Deterministic scoring changes:** Any change to weights, thresholds, or findings in `server/modules/risk/riskEngine.ts` must bump `RISK_POLICY_VERSION` and include unit tests confirming reproducibility.
- **No silent fake data:** Every UI metric, chart, and table must be backed by real persisted API responses.
- **UI consistency:** Follow the tokens, typography, and zero-pill discipline documented in [`BRAND.md`](BRAND.md) and reuse primitives from `src/components/ui/`.
- **Database migrations:** Add new tables or columns via versioned migrations in `server/db/migrations.ts`; never mutate historical migrations.

---

## Pull Request Checklist

Before opening a pull request, run:

```bash
npm run lint    # TypeScript type-check (tsc --noEmit)
npm test        # Unit + full-stack integration suite
npm run build   # Production Vite bundle check
```

In your PR description, include:
1. What changed and why.
2. Any migration, env var, or API contract impact.
3. Screenshots for UI changes (desktop + mobile when layout is touched).
