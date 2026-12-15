# KK Brain Walmart pod — phases (small)

**One phase per job.** Auto-chain off until promoted from Backlog. `**Auto-run-gated:** off` — gated **7, 8, 9** (spend / deploy / live qty). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / research docs |
| `F` | Code |
| `X` | Docs / evidence |
| `solo` | Shared files, spend, live writes, close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + gates (solo) | Not started | - | solo | Require plan **21** Done (or waiver naming 21), plans **05**/**09** Done, capital ~$1k reserved **or** waiver line in README. Count `[functions.*]`. Record EIN / home ship / no-GTIN facts. Mark indexes Active; Auto-chain on; Auto-run-gated off. | Gates recorded; Active; phase 1 Done | Spend; apply; call Walmart API |
| 2 | Eligibility + capital brief | Not started | 1 | P | Write `WALMART-ELIGIBILITY.md`: EIN, ecom history links, home returns SLA story, GS1 vs exemption, referral fee band for KK categories, capital spend table. | File exists; phase 2 Done | Apply to Walmart; buy GS1 |
| 3 | Official API map | Not started | 1 | P | Write `WALMART-API.md` from developer.walmart.com: token, inventory GET/PUT, items, orders; rate-limit note; sandbox note. No secrets. | File names endpoints; phase 3 Done | Call live API; store Client Secret |
| 4 | Pure qty rules | Not started | 1 | F | `_shared/brainWalmartQty.ts` (or equivalent): lower-only target ≤ sellable; refuse do-not-list / backorder / unknown sellable. Self-test. No network. | p4 self-test exits 0; phase 4 Done | Call Walmart; edit safe-act yet |
| 5 | Wire preview/confirm/undo | Not started | 4 | solo | Add Walmart lower modes on `brain-safe-act` (names locked in findings) **or** document skip if function-cap forces a later path. Seatbelts + decision log. Source-scan self-test. | p5 self-test exits 0; phase 5 Done | Deploy; live write; raise qty |
| 6 | Phone or admin confirm shell | Not started | 5 | F | Minimal page or reuse pattern for before/after Confirm + Undo. Large buttons. | node --check; phase 6 Done | Push; spend |
| 7 | Seller apply + GS1 (GATED) | Not started | 2, 3 | solo | Owner go: apply Walmart Marketplace with EIN + storefront links; buy GS1 pack **or** start GTIN exemption path. Record costs and approval/rejection in EVIDENCE. Cap spend to reserved capital. | Evidence has apply result + GTIN path; phase 7 Done | Exceed capital; fake UPCs |
| 8 | Credentials + deploy (GATED) | Not started | 5, 6, 7 | solo | Owner go: if approved, create API Client ID/Secret in Seller Center (do not print secret); deploy changed function(s); unauth → 401; function count ok. If rejected, write skip and still deploy only if code is harmless. | EVIDENCE has 401 or rejection skip; phase 8 Done | Live qty write; `db push` |
| 9 | Smoke ≤10 SKUs (GATED) | Not started | 7, 8 | solo | Owner go: list ≤10 allowed SKUs (GTIN or exemption); preview lower; confirm one; undo; record act ids. Flags off after. | Evidence raise/lower path for Walmart lower-only; phase 9 Done | Bulk catalog; raise above sellable |
| 10 | Runbook + close (solo) | Not started | 9 | solo | `RUNBOOK.md` (fees, GTIN, home SLA, when to revisit WFS). Status Done on README + indexes + roadmap. Auto-chain off. No `-Chain`. | Four Done statuses; phase 10 Done | Start another channel plan’s code |

**Solo:** 1, 5, 7, 8, 9, 10
