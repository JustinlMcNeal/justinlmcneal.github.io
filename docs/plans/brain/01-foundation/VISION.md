# KK Brain — vision

**Status:** Locked from owner interview **2026-12-05**. Refine only with owner; do not treat unimplemented bots as live.

## Why

Manual ops cannot keep up as KK adds **eBay + storefront + (later) Amazon + social**. Sales today lean on eBay; future spend (Grok, Amazon API, creative tools) needs **fiscal gates**. The Brain is the long-term ops layer: more information, faster loops, profit-aware choices — starting small, shaped for more pods later.

**#1 fear:** marketplace **ban/strike**. Ban risk beats stockout or overspend. Prefer low-ban-risk sources and APIs; gray-area scrapers stay tensioned against that rule.

## What it is

A **hub + spoke** system operated as **KK Crew**, with **Smojo** as CEO:

| Piece | Role |
|---|---|
| **Core (hub)** | Catalog, stock, landed CPI, brand voice, dynamic floor logic, event vocabulary (`stock_changed`, `oos`, `new_bundle`, …) |
| **Channel pods** | eBay · Amazon · KK site · Social/creative — each with rules, APIs, audiences (**policy packs**, not duplicate depts) |
| **KK Crew departments** | Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support (+ **Advisor** weekly) |
| **Smojo (CEO)** | Orchestrates pods/depts; enforces locks; face of Brain to Justin |
| **Operator surface** | **Email** digests v1 (`mcneal.justin99@gmail.com`); evolve to **KK PWA push + in-app Brain chat**; Admin “Brain” page later with **decision log** |

## What it is not

- One god-bot that scrapes competitors and freely mutates every marketplace (eBay ToS / API license risk)
- Autopilot that ignores profit
- Social/Higgsfield spend before gates
- A replacement for admin inventory as SOT
- Extra KK-site daily digests (Pulse = eBay/Brain only for now)
- Empty daily emails — fire **only when actionable**, anytime trigger (not morning-only). Timezone for copy / “morning” framing: **US Eastern (America/New_York)**

## Autonomy ladder

```text
Sense → Judge (rules + model) → Propose → Act (with audit) → Learn
```

Owner wants **high autonomy** (orders stock + packs; Brain improves listings/ops). Still prefer:

1. **v0** — email Pulse only (handoff → `brain/02-ebay-pulse`)
2. **v1** — propose + log; optional bounded acts (qty sync, obvious OOS, draft titles)
3. **v2** — price/title/ads inside dynamic floors + audit log on Brain page

Early Pulse weeks: **safe acts only**; **price/end stay propose-only** until trusted. No named never-auto hard stops yet.

## Decision metric + soft bar

Optimize for **profit after fees, ads, shipping, landed CPI** — not vanity revenue. Soft bar **~$2 profit / sale** with context (bundle/multi-buy path, compete-to-sell). Fiscal gates use Orders-page **combined profit** (see PROFIT-SOT.md).

## Fiscal roadmap (combined **profit**)

| Gate | ~Monthly profit | Unlocks |
|---|---:|---|
| Cover AI | **$100** | Sustain Grok; Brain Pulse ongoing |
| Amazon | **$150** | Revisit SP-API (~$40/mo, owner 2026-12-06); Amazon pod |
| Creative | **$200** | Higgsfield-class (or better); Social pod creative |

Smojo may **suggest** raising gates when crushed; owner decides. Usage: Super ~$100 weekly pool — at ~70% pause **heavy** only (USAGE.md).

## eBay-first 30-day themes (Pulse handoff)

- Stock / eBay qty sync traps
- Multi-buy / 2-pack rate (bundles plan learnings)
- CTR / title / image gaps
- Ad waste vs stock
- Revive checklist progress + propose-end candidates
- Soft floor / low-profit sale flags
- Velocity spike alerts (email early even if restock formula isn’t “order now”)

## SKU intelligence

- **Revive checklist** before propose-end, with recorded results
- **Product score**: overall + per platform (profit · velocity · listing health · stock health · cross-channel upside)
- Cross-learn: “works on Amazon → try pattern on eBay” (when Amazon returns)
- Learning: **one lever at a time**; windows by change type; keep + tag inconclusive; revert only on clear harm

## Marketing channels in scope

- Marketplace listings + ads
- KK site (highest margin; packing CTA destination)
- Social (paused creative gen until gate)
- **Physical:** packing thank-you + tracked **15%** QR CTAs — see MARKETING-CONTEXT.md

## Channel order (later)

**eBay → Amazon → TikTok Shop** (ignore TikTok until then). Default **list everywhere** unless do-not-list / IP / site-only backorder–hack-order.

## Success for *this* plan

Paper foundation only: shared language, locks, sketches, handoff to Pulse — not a running multi-bot team yet.

## Success for first Pulse era (owner)

Any of: **better profits**, **solid plans that clearly lead to profit**, or visible **growth**.
