# Seller-initiated offers (runbook)

Plan: [`docs/plans/brain/42-seller-initiated-offers/`](../plans/brain/42-seller-initiated-offers/README.md)

## What it does

Every 15 minutes (cron `brain-seller-offer-tick`, `*/15 * * * *`; was every 2 hours until 2026-12-28) Brain asks eBay which listings have interested buyers (watchers) and sends them a 5%, 10% or 15% offer, the largest that keeps the price at or above the plan 65 hard floor (`max($2, 10% landed)` after conservative cost and label). Offers last 4 days (the only duration eBay allows on EBAY_US since Negotiation API v1.1.2), buyers may counter (allowCounterOffer true; falls back to off only if eBay rejects it), and each offer carries a warm message built from the product name. eBay cannot recall a sent offer, so there is no undo.

## Pieces

| Piece | Where |
|---|---|
| Tick | `brain-ebay-pulse` mode `seller_offer_tick` (cron secret or service key; admin JWT may only `dry_run`) |
| Send / draft | `brain-safe-act` mode `seller_offer_auto` (cron secret or service key only; 401 otherwise) |
| Confirm path | `brain-safe-act` `seller_offer_preview` (draft bell) and `seller_offer_confirm` (one send), admin only |
| Logic | `supabase/functions/_shared/brainSellerOffer.ts` (I/O), `brainSellerOfferPolicy.ts` (pure rules), `ebayNegotiation.ts` (eBay client) |
| Log | `brain_seller_offer_log` (one live row per listing per Eastern day; no buyer data) |
| Cron SQL | `supabase/SETUP_SELLER_OFFER_TICK_CRON.sql`, `scripts/supabase/schedule-seller-offer-tick-cron.mjs` |

## Switches (brain_settings)

| Key | Effect |
|---|---|
| `acts_enabled` | Kill switch. False = nothing runs. |
| `act_type_enabled.ebay_seller_offer` | Master flag. Missing or false = off. |
| `act_type_enabled.seller_offer_auto` | True = send without Confirm. False = draft a Confirm bell (theme `soft_profit`, payload kind `seller_offer_draft`). |
| `daily_caps.ebay_seller_offer` | Sends per Eastern day. Default 5, never above 10. |

Unreadable settings = off.

## Never sent to

- `ebay_do_not_list` SKUs (unknown counts as do-not-list)
- Site-only backorder SKUs, zero sellable qty
- Frozen adult coins KK-0025, KK-0034, KK-0034B, KK-0054. Sellable novelty coins KK-0067, KK-0069 and Lucky Set can receive seller offers.
- SKUs with an open experiment (plan 49 title, plan 54 price / ads / offer)
- A listing offered in the last 4 days, or with an offer still open
- Any listing where no discount clears the hard floor (missing cost = skip)

## Commands

Dry run (lists eligible listings and planned offers, sends nothing):

```powershell
node scripts/supabase/invoke-brain-pulse.mjs --mode seller_offer_tick --dry-run
```

Schedule the cron (gated phase 5 only, after the live smoke):

```powershell
node scripts/supabase/schedule-seller-offer-tick-cron.mjs --dry-run   # prints SQL with secrets masked
node scripts/supabase/schedule-seller-offer-tick-cron.mjs
```

Check the log:

```powershell
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-seller-offer-check.sql
```

## Turn it off

Set `act_type_enabled.ebay_seller_offer` to false (or `seller_offer_auto` to false to go back to Confirm bells). To stop the cron: `SELECT cron.unschedule('brain-seller-offer-tick');`.

## When something fails

A failed tick or send writes one health bell per Eastern day (dedupe `seller-offer-fail:<eastern_date>`). Check `brain_seller_offer_log` rows with status `failed` and their `error`, then the eBay token. The next tick retries; a retry always re-checks `find_eligible_items` first.

## Judge outcomes (phase 4)

Every real tick (not dry_run), after sends, `seller_offer_auto` judges sent offers older than 3 days that have no `judged_at`:

- **Converted:** an eBay order (session `ebay_*`) for the listing's product code arrived between the send and send + 3 days, at or near the offer price (at most offer + max($0.50, 5%)). The earliest such order wins.
- **Not converted:** no such order.
- **Profit:** `v_order_summary_plus.profit_cents` (plan 47 true profit) when every line of that order is this product and the label is known; otherwise null (multi-line orders are not prorated).
- Writes `judged_at`, `outcome`, `order_id`, `sale_price_cents`, `profit_cents` once (guarded by `judged_at IS NULL`).
- A judge failure, like a failed call or send, writes one health decision and bell per Eastern day (`seller-offer-fail:<eastern_date>`). Response field: `judge`.

## Offer context (plan 72, 2026-12-22)

With `brain_growth_config.offer_context_enabled` true (on since 2026-12-22) and fresh, non-thin plan 71 comps, `buildSellerOfferPlan` ranks candidates by plan 70 `priority_score` instead of listing id, and picks the smallest discount step that brings our landed price to the market median while clearing the floor. Listings at or below market p25 are skipped (`context_at_or_below_p25`). No comps, thin or stale comps, or a read error = today's behavior. Floor, frequency, caps, and kill switch are unchanged. Off: set `offer_context_enabled = false`. See [winner-cloning-impression-growth.md](winner-cloning-impression-growth.md).
