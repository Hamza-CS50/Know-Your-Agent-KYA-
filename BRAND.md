# KYA Brand Guidelines

**Know Your Agent (KYA)** is an enterprise AI agent identity, verification, risk assessment, and trust infrastructure platform.

Our visual language communicates cryptographic precision, operational clarity, and calm authority—inspired by high-craft developer and security infrastructure tools, never decorative consumer dashboards.

---

## Positioning & Voice

- **Primary tagline:** *Verify the agent before you trust the agent.*
- **Category:** AI Agent Identity & Trust Infrastructure
- **Tone:** Direct, technical, factual, restrained. Avoid hype adjectives ("revolutionary", "magical", "next-gen") and never claim security guarantees that are not enforced server-side.

---

## Logo Assets

All official vector assets live in `public/brand/`:

| Asset | File | Use Case |
| --- | --- | --- |
| **Icon Mark** | `public/brand/kya-mark.svg` | Favicon, app icon, avatars, compact headers (≥ 16px) |
| **Dark Lockup** | `public/brand/kya-logo-dark.svg` | GitHub dark README, dark UI headers, slide decks |
| **Light Lockup** | `public/brand/kya-logo-light.svg` | Documentation sites, print, light backgrounds |
| **README Banner** | `docs/assets/kya-banner.jpg` | GitHub social preview, release headers (16:9) |

### Mark Anatomy

The geometric mark encodes three elements of KYA's trust model:
1. **Perimeter Frame (`#ECEEF2`)** — Tenant isolation and policy boundary.
2. **Angled Keystone (`#4E82F0`)** — Identity verification and cryptographic attestation (`K`).
3. **Anchor Node (`#2FBE7A`)** — Confirmed, unrevoked trust state.

### Usage Rules

- Maintain clearspace equal to at least 25% of the mark height on all four sides.
- Do not add drop shadows, outer glows, neon gradients, or rotations.
- Do not recolor the mark outside the approved dark (`#0A0B0E`) or light (`#FFFFFF`) pairings.

---

## Color Palette

### Surfaces & Borders (Dark Infrastructure Default)

| Token | Hex / Value | Usage |
| --- | --- | --- |
| `--color-canvas` | `#0A0B0E` | Page background & recessed input base |
| `--color-surface` | `#0F1115` | Primary hairline containers & tables |
| `--color-surface-elevated` | `#14171D` | Slide-over drawers, modals, hover states |
| `--color-surface-subtle` | `#181C24` | Table header bands & code chrome |
| `--color-border-hairline` | `rgba(255, 255, 255, 0.08)` | Default single-elevation divider |
| `--color-border-strong` | `rgba(255, 255, 255, 0.14)` | Interactive control borders & focus edges |

### Ink & Accent

| Token | Hex | Usage |
| --- | --- | --- |
| `--color-ink-primary` | `#ECEEF2` | Primary headings, labels, primary monochrome button fill |
| `--color-ink-secondary` | `#9BA3B4` | Body copy, table metadata, secondary nav |
| `--color-ink-muted` | `#6C7486` | Timestamps, table column headers, hints |
| `--color-signal-blue` | `#4E82F0` | Focus rings, active chart line, structural highlights |
| `--color-signal-blue-soft` | `#7AA2F7` | Inline identifiers, evidence refs, sequence numbers |

### Semantic Status Signals (Strictly Data-State Only)

| State | Dot / Bar Hex | Text Hex |
| --- | --- | --- |
| Verified / Active / Low / Intact | `#2FBE7A` | `#5FD99D` |
| Pending / Moderate / Restricted | `#E0A23A` | `#EAB962` |
| High / Expired / Suspended | `#EB7B3E` | `#F09A6A` |
| Critical / Revoked / Rejected / Failed | `#E35656` | `#F08080` |
| Draft / Neutral | `#8A93A6` | `#9BA3B4` |

---

## Typography

| Role | Font Family | Guidance |
| --- | --- | --- |
| **Display & Headings** | `Plus Jakarta Sans` | SemiBold/Bold, tight `-0.025em` tracking on `h1`, `-0.01em` on `h2`–`h4` |
| **Interface & Body** | `DM Sans` | Regular/Medium at `12px`–`15px` for dense scannability |
| **Identifiers & Data** | `JetBrains Mono` | `kya_agent_*`, `kya_cred_*`, SHA-256 hashes, timestamps, JWS tokens, tabular scores |

Always enable `font-variant-numeric: tabular-nums` on numbers, counters, scores, and timestamps.

---

## UI Discipline

- **Single-elevation depth:** Hairline 1px borders instead of nested cards or heavy drop shadows.
- **Zero pill clutter:** Static statuses and severities use a 6px static dot/square plus crisp text—never rounded bordered pill badges.
- **No decorative motion:** Reserve transitions for crisp interaction states; honor `prefers-reduced-motion`.
- **No fake telemetry:** Every number, chart point, and status must come from live server data.
