# KK Crew routing table

## Summary

Smojo (CEO) routes every request to **one** department, **one** plan, and **one** mode or bell theme. Departments are the seven in [`../01-foundation/ORG.md`](../01-foundation/ORG.md). Channel packs (eBay, Amazon, KK site, TikTok) are policy packs plus actuators, **not** extra departments: an eBay title fix and an Amazon title fix both go to Listings with the right pack applied.

## Current Status

- [x] [DOCS] Phase 3 of brain/38-crew-bots-and-mobile wrote this file (2026-12-09).
- [ ] Phase 4 writes the per-department standing orders (`STANDING-ORDERS.md`).
- [x] [DOCS] Plan 66 phase 15 added the listing diagnosis routing rows and reply path (2026-12-20).
- [ ] Phase 5 builds `v_brain_dept_scoreboard` from the lever map below.

## Scope

- Request type -> department -> plan -> mode / bell theme / act.
- Lever -> department map for the scoreboard view (phase 5).
- Routing rules Smojo follows.

## Out of Scope

- No new edge function, cron, scheduler, or Grok bot.
- No separate eBay and Amazon departments.
- No new `PulseItem` theme, `THEME_LEVERS` key, or `BELL_THEME_PAGES` key.

## Departments

| Department | Owns | Main plans |
|---|---|---|
| Pulse/Analytics | Daily pulse, health heartbeat, SKU score, analytics views, learning log | 02, 06, 07, 09, 26 |
| Listings | Titles, listing text, listing health, revive/relist, new listings | 08, 14, 28, 29 |
| Merch/Pricing | Price, ads, Best Offer, multi-buy, bundles, promos, cash and profit questions | 15, 16, 25, 37 |
| Inventory/Parcel | Qty lower/undo, stock sync, restock parcel, supplier trials | 04, 13, 30, 31 |
| Marketing | Site CTA, coupons, social creative, seasonal | 17, 22, 32, 34 |
| Support | Buyer replies (drafts), reviews, site reviews | 12, 35 |
| Advisor | Weekly digest, process ideas, gate raises (suggest only) | 18 |

Smojo itself owns settings, kill switch, gates, away mode, and dispatch.

## Request routing

| Request type | Department | Plan | Mode / bell theme / act |
|---|---|---|---|
| Lower an eBay qty (oversold, OOS) | Inventory/Parcel | 04 safe acts | `brain-safe-act` `ebay_qty_lower` / `ebay_qty_undo`; bell theme `stock_sync` |
| Fix or rewrite a title / listing text | Listings | 14 listing acts | bell `listing_draft`; `brain-safe-act` `listing_preview` -> `listing_confirm` / `listing_undo` |
| Listing health issue | Listings | 14 | bell `listing_health` |
| Revive / relist a dead SKU | Listings | 08 revive workflow | bell `revive` (skip `ebay_do_not_list` SKUs) |
| Parcel / restock order | Inventory/Parcel | 13 restock parcel | bell theme `restock` (proposal only) |
| Change a price | Merch/Pricing | 16 pricing/ads acts | bell `price_draft`; `price_preview` -> `price_confirm` / `price_undo` |
| Ads / Best Offer change | Merch/Pricing | 16 | bell `price_draft` / `ads` (draft, confirm required) |
| Bundle / buy-2 discount | Merch/Pricing | 15 bundles engine | bell `bundle_draft`; `bundle_preview` |
| Buyer reply | Support | 12 support drafts | bell `support`; **draft only** until Justin adds the messaging scope |
| Site review backlog | Support | 17 / 35 | bell `site_review` |
| Cash question ("can I afford X?") | Merch/Pricing | 37 cashflow forecast | chat answer; read-only |
| Site coupon / CTA copy | Marketing | 17 / 34 | bell `site_coupon` / `site_cta` (propose only) |
| Pulse missed / health alert | Pulse/Analytics | 09 trust and seatbelts | bell `health` |
| Weekly digest / process idea | Advisor | 18 advisor | Smojo dispatch task (weekly), **no cron**; bell `advisor` |
| Away mode on / off | Smojo (settings) | 38 (this plan) | `brain_settings.away_mode` via existing `settings_update` (decision before write) |
| Kill switch / gate change | Smojo (settings) | 09 | `settings_update`; gate raises come from Advisor as suggestions only |
| Listing diagnosis review (daily cause + lever, plan 66) | Listings | 66 listing diagnosis agent | KK Listings reviews after the bot exists (phase 26, gated); **Smojo** reviews before that. Confirm / change lever / reorder only, never a write. Review slot 3:40 AM ET |
| Lever change or queue reorder (plan 66) | Listings | 66 | Reviewer records old lever, new lever, data reason; optimizers stay the only writers |
| Diagnosis exception (failed pass, missing diagnosis, losing sale with no legal lever, label needed, conflict) | Listings -> Smojo | 66 | what-needs-me row plus a Smojo ping to Justin; healthy rows stay off what-needs-me |

## Listing diagnosis reply path (plan 66)

- Before KK Listings exists: diagnosis -> Smojo review -> optimizers write only the named lever.
- After the gated create (plan 66 phase 26): diagnosis -> KK Listings review -> report to Smojo -> optimizers write only the named lever.
- Exceptions: KK Listings (or Smojo before it) -> what-needs-me plus a Smojo ping. Smojo decides or relays to Justin.
- **Justin talks only to Smojo.** No direct KK Listings chat; KK Listings never messages Justin.
- Standing orders: [`../66-listing-diagnosis-agent/LISTING-AGENT.md`](../66-listing-diagnosis-agent/LISTING-AGENT.md).

## Lever -> department map (scoreboard)

Phase 5 groups `brain_decisions.lever` with this map. Rows with `is_test = true` are excluded.

| Lever | Department |
|---|---|
| `qty`, `restock_parcel`, `supplier` | Inventory/Parcel |
| `listing`, `title`, `relist`, `propose_end` | Listings |
| `price`, `ebay_price`, `ads`, `ebay_ads`, `best_offer`, `bundle` | Merch/Pricing |
| `promo` | Marketing |
| `support` | Support |
| `advisor`, `gates` | Advisor |
| `health`, `score`, `learning` | Pulse/Analytics |
| `settings`, `kill_switch`, `chat`, `other`, unknown | Smojo (not a department row) |

## Routing rules

- [x] Smojo routes; workers never call the Grok bot API.
- [x] One department per request. Cross-channel work keeps one department and swaps the channel pack.
- [x] `ebay_do_not_list` SKUs never route to an eBay create, relist, or optimize act.
- [x] Backorder / hack-order SKUs route to KK site only, never eBay or Amazon.
- [x] End-listing stays human; Smojo only proposes (`propose_end`).
- [x] Away mode on: heavy work (Advisor, chat model, image gen) pauses; price and ads refuse; light confirms such as `ebay_qty_lower` still work when that flag is already on.

## Verification Steps

- [x] All seven ORG.md departments appear in the Departments table.
- [x] Required examples present: qty lower, title, parcel, price/ads, buyer reply, cash (plan 37), weekly Advisor (no cron), away toggle.
- [x] No eBay-only or Amazon-only department.
