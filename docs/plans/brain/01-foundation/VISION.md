# KK Brain — vision (draft)

**Status:** Draft from owner interview 2026-12-05. Refine in foundation phases; do not treat unimplemented bots as live.

## Why

Manual ops cannot keep up as KK adds **eBay + storefront + (later) Amazon + social**. Sales today lean on eBay; future spend (Grok, Amazon API, creative tools) needs **fiscal gates**. The Brain is the long-term ops layer: more information, faster loops, profit-aware choices — starting small, shaped for more pods later.

## What it is

A **hub + spoke** system:

| Piece | Role |
|---|---|
| **Core (hub)** | Catalog, stock, landed CPI, brand voice, dynamic floor logic, event vocabulary (`stock_changed`, `oos`, `new_bundle`, …) |
| **Channel pods** | eBay · Amazon · KK site · Social/creative — each with its own rules, APIs, audiences |
| **Pod workers** (later) | Analytics, listing optimize, pricing/bundles, ads, lifecycle — not day-one |
| **Smojo (CEO)** | Orchestrates pods; enforces locks; face of Brain to Justin |
| **Pod managers / workers** (later) | Named roles once frozen — analytics, listing, parcel, marketing, … |
| **Operator surface** | Email digests v1; future Admin “Brain” page with **decision log** |

## What it is not

- One god-bot that scrapes competitors and freely mutates every marketplace (eBay ToS / API license risk)
- Autopilot that ignores profit
- Social/Higgsfield spend before gates
- A replacement for admin inventory as SOT

## Autonomy ladder

```text
Sense → Judge (rules + model) → Propose → Act (with audit) → Learn
```

Owner wants **high autonomy** (limited time to click approve). Still prefer:

1. **v0** — email pulse only (this foundation hands off Pulse scope)
2. **v1** — propose + log; optional bounded acts (qty sync, obvious OOS)
3. **v2** — price/title/ads inside dynamic floors + audit log on Brain page

## Fiscal roadmap (combined **profit**)

| Gate | ~Monthly profit | Unlocks |
|---|---:|---|
| Cover AI | **$100** | Sustain Grok; Brain Pulse ongoing |
| Amazon | **$150** | Revisit SP-API (~$25); Amazon pod |
| Creative | **$200** | Higgsfield-class (or better); Social pod creative |

Soft bar on ordinary sales: **~$2 profit** after fees/ads/ship/CPI, judged with **bundle path** and **compete-to-sell** reality (see README locks).

## eBay-first 30-day themes (Pulse handoff)

All matter; Pulse should cover in brief form:

- Stock / eBay qty sync traps
- Multi-buy / 2-pack rate (bundles plan learnings)
- CTR / title / image gaps
- Ad waste vs stock
- Revive checklist progress + propose-end candidates
- Soft floor / low-profit sale flags

## SKU intelligence (design in later phases)

- **Revive checklist** before kill (bundle, price, images, title, ads, …) with results
- **Product score**: overall + per platform
- Cross-learn: “works on Amazon → try pattern on eBay” (when Amazon returns)

## Marketing channels in scope (context)

- Marketplace listings + ads
- KK site
- Social (paused creative gen)
- **Physical:** packing / label print **KK site advert** (higher margin on site) — see [`MARKETING-CONTEXT.md`](MARKETING-CONTEXT.md)

## Success for *this* plan

Paper foundation only: shared language, locks, sketches, handoff to a Pulse implementation plan — not a running multi-bot team yet.

## Success for first Pulse era (owner)

Any of: **better profits**, **solid plans that clearly lead to profit**, or visible **growth** — not vanity metrics alone.
