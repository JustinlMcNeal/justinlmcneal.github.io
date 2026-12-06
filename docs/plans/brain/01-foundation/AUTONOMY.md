# KK Brain — autonomy ladder + safety

**Status:** Foundation sketch. High-autonomy owner preference; Pulse starts propose-heavy.

## Ladder

```text
Sense → Judge (rules + model) → Propose → Act (audit) → Learn
```

| Stage | What happens | Pulse v1 default |
|---|---|---|
| **Sense** | Stock, fees, CTR, ads, sell-through, CTA scans, reviews | On |
| **Judge** | Floors, soft ~$2 bar + bundle context, do-not-list, ToS sniff when relevant | On |
| **Propose** | Email / log: titles, prices, ends, restock, revive steps | **Default** |
| **Act** | Bounded writes with audit | **Safe only** early (flags, draft titles, obvious OOS sync) |
| **Learn** | One lever at a time; keep inconclusive; revert only on clear harm | Design now; ship in Pulse era |

## What may auto later (within rules + audit)

- Qty / OOS sync from admin SOT
- Draft buyer-message replies (Justin approves; notify every message)
- Title/desc rewrites + log
- New bundles when math clears (respect do-not-list)
- Ad rates including 0% if sale stays ≥ soft profit bar
- Best Offer within rules
- Vendor-baseline → AI-improved photos (heavy usage — treat as heavy work)
- Gift-season title/bundle tilt in season windows

## Always propose (until trusted)

- Price changes that move floors
- End / kill listings (only after revive checklist)
- Amazon SP-API spend / creative tool spend
- Supplier quality hunt / 1688 deep search (ping Justin; optional manual button later)
- Gate raises ($100/$150/$200) — Smojo suggests, owner decides

## Caps / seatbelts

Owner: **no required never-auto hard stops** for now. Optional later seatbelts (parked Q3):

- Max $ moved per day on prices
- Max listings ended per week
- Force human confirm on first N price acts after trust milestone

Until then: **audit log + email visibility** are the seatbelt. Sacred manual-only: **none named**.

## Soft profit posture

Default **~$2 / sale** after fees, ads, ship, landed CPI — **with context**:

- Don’t force $2 if that price never sells vs market
- Don’t kill a thin single if its 2-pack / multi-buy clears healthy profit
- Ads must not push a sale into negative contribution

## Usage throttle (safety for the week)

At **~70%** of weekly Super pool: keep **light** (stock/OOS, support drafts, short actionable Pulse); pause **heavy** (Advisor deep dives, image gen on plan, multi-agent research). Empty pool → wait for reset (USAGE.md).

## Support + PII

Brain may use **full order details** when needed for drafts/support. Voice: chill but professional. Quiet hours: none.
