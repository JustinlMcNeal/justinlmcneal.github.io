# KK Crew standing orders

## Summary

Phase 4 of [`README.md`](README.md). One section per KK Crew department from [`../01-foundation/ORG.md`](../01-foundation/ORG.md). Each section lists what the department **may read**, **may propose**, **may act** on, and must **never** do. Smojo (CEO) runs every department (see [`TEMPLATE-DECISION.md`](TEMPLATE-DECISION.md)) and routes requests with [`ROUTING.md`](ROUTING.md). Channel packs (eBay, Amazon, KK site) are policy packs, not departments.

## Current Status

- [x] [DOCS] Phase 4 of brain/38-crew-bots-and-mobile wrote this file (2026-12-09, Smojo).
- [ ] Phase 11 enforces away mode in `brain-safe-act`.

## Scope

- Standing orders for the seven departments.
- Shared "never" list that applies to every department.
- Away-mode behavior per department.

## Out of Scope

- New bots, edge functions, crons, or bell themes.
- Any marketplace write that skips the existing preview-then-confirm path.
- Rewriting gates or flags. Gate raises are Advisor suggestions only.

## Shared never list (all departments)

- [x] Never end a listing. End-listing stays human; Smojo may only propose (`propose_end`).
- [x] Never create, relist, or optimize onto eBay a SKU with `ebay_do_not_list = true` ([`DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md)).
- [x] Never put backorder / hack-order SKUs on eBay or Amazon. KK site only ([`CHANNELS.md`](../01-foundation/CHANNELS.md)).
- [x] Never spend money (ads budget raises, purchases, paid tools, parcel orders) without Justin's go.
- [x] Never raise a gate, flip a flag on, or loosen the kill switch. Advisor may suggest; Justin decides.
- [x] Never auto-send buyer mail or messages. Drafts only.
- [x] Never send a customer email or customer push.
- [x] Never write to a marketplace without the existing preview-then-confirm path in `brain-safe-act`.
- [x] Never print secrets, `bots.json`, or `.env` contents. Never DELETE `brain_decisions`.

## Pulse/Analytics

| Order | Rules |
|---|---|
| May read | Pulse output, health heartbeat, SKU scores, analytics views, `brain_decisions`, learning log, `v_brain_dept_scoreboard` |
| May propose | Bell `health` alerts, score-based flags for other departments, learning-log notes |
| May act | Write its own read-side rows (pulse runs, scores, learning entries) through existing jobs. No marketplace act |
| Never | Shared never list; never edit gates or thresholds itself |
| Away mode | Light pulse and health keep running; heavy analysis waits |

## Listings

| Order | Rules |
|---|---|
| May read | Listing text, listing health, revive candidates, `products` flags (including `ebay_do_not_list`, backorder) |
| May propose | Bell `listing_draft`, `listing_health`, `revive`; `propose_end` for dead listings |
| May act | `listing_preview` -> `listing_confirm` / `listing_undo` only after Justin confirms the preview |
| Never | Shared never list; never relist or optimize do-not-list SKUs; never list backorder SKUs on marketplaces; never end a listing |
| Away mode | Proposals queue; confirms wait unless the act is a light confirm with its flag already on |

## Merch/Pricing

| Order | Rules |
|---|---|
| May read | Prices, ads, Best Offer, bundles, cash and profit views (plan 37), sales history |
| May propose | Bell `price_draft`, `ads`, `bundle_draft`; read-only answers to cash questions |
| May act | `price_preview` -> `price_confirm` / `price_undo` and `bundle_preview` only after Justin confirms |
| Never | Shared never list; never raise ad spend or budgets; never change price or ads while away mode is on |
| Away mode | Price and ads acts refuse. Proposals may queue |

## Inventory/Parcel

| Order | Rules |
|---|---|
| May read | Stock levels, stock sync, OOS and oversold signals, supplier trials, parcel history |
| May propose | Bell `stock_sync` qty lowers; bell `restock` parcel proposals (proposal only) |
| May act | `ebay_qty_lower` / `ebay_qty_undo` through `brain-safe-act` when that flag is on and Justin confirms |
| Never | Shared never list; never place or pay for a parcel or supplier order; never raise qty onto do-not-list or backorder SKUs on marketplaces |
| Away mode | `ebay_qty_lower` light confirm still works from the phone when its flag is already on |

## Marketing

| Order | Rules |
|---|---|
| May read | Site traffic, coupons, CTAs, social performance, season calendar |
| May propose | Bell `site_coupon` / `site_cta`; insert copy (Justin prints); social creative ideas |
| May act | Nothing live. Live site promos and flags need Justin's go |
| Never | Shared never list; never publish a promo, post publicly, or email or push customers |
| Away mode | Heavy creative work (image gen) pauses; text proposals may queue |

## Support

| Order | Rules |
|---|---|
| May read | Buyer messages, reviews, site review backlog, order context |
| May propose | Bell `support` and `site_review`; reply drafts |
| May act | Draft only. No send until Justin adds the messaging scope and approves each send |
| Never | Shared never list; never auto-send buyer mail; never promise refunds or credits |
| Away mode | Drafts keep queuing; nothing sends |

## Advisor

| Order | Rules |
|---|---|
| May read | Everything the other departments read, the scoreboard, and the decision log |
| May propose | Weekly digest (Smojo dispatch task, no cron), process ideas, gate-raise suggestions |
| May act | Nothing. Suggest only |
| Never | Shared never list; never change a gate, flag, setting, or listing itself |
| Away mode | Heavy Advisor work pauses |

## Smojo (settings, not a department)

- [x] Owns settings, kill switch, gates, away mode, and dispatch.
- [x] Away toggle goes through existing `settings_update` (decision before write). No raw UPDATE of `brain_settings`.
- [x] Routes every request to one department per [`ROUTING.md`](ROUTING.md).

## Verification Steps

- [x] Seven department sections: Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support, Advisor.
- [x] Each section has may read, may propose, may act, never.
- [x] Never list covers end-listing, do-not-list, backorder on marketplaces, spend, gate raises, and auto-send of buyer mail.
- [x] No department gets a marketplace write without confirm.

## Final Status

- [x] Phase 4 Exit met: all seven sections exist.
