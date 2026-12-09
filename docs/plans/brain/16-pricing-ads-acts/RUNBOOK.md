# KK Brain pricing and ads: runbook

How price, ad-rate, and Best Offer acts work in `brain-safe-act` (plan 16). Rules: [`README.md`](README.md) · phases: [`PHASES.md`](PHASES.md).

## The one rule

**Every change is propose, then confirm, one lever per SKU per act.** Nothing reprices on a schedule. Nothing ends a listing, ever (no `withdraw`, `delete_item`, or `delete_offer`). Undo restores the previous value; it never ends the listing.

## Flow

1. **Preview** (`price_preview`): DB only. It reads the stored `ebay_price_cents` and `ebay_ad_rate_pct` and never calls `get_listing_ad`, `sync_listing_ad`, or `update_offer`. It writes one `proposed` decision (real lever token) and one `price_draft` bell with `decision_id` and an idempotent `dedupe_key`. A preview that finds nothing writes zero rows or a clear refuse reason.
2. **Confirm** (`price_confirm`, from the bell's Confirm button): re-checks everything below, then makes exactly one eBay call for that lever, logs a `brain_act_log` row (before/after snapshot), and opens one experiment.
3. **Undo** (`price_undo`, from the bell on applied rows): restores `before_price_cents`, the previous ad (set it again at the old bid, minimum 2%, or remove it if it was off), or the previous Best Offer terms. It refuses if the live value no longer matches the logged `after_*` value, if the SKU is on the do-not-list, or if the kill switch is off.

## Levers

| Token | `canonicalLever` | eBay call |
|---|---|---|
| `ebay_price` | `price` | `ebay-manage-listing` `update_offer` with `priceCents` (> 0) |
| `ebay_ads` | `ads` | `ebay-manage-ads` `set_listing_ad` or `remove_listing_ad` |
| `best_offer` | `ship_offer` | `update_offer` `bestOfferTerms` (`bestOfferEnabled`, `autoAcceptPrice`, `autoDeclinePrice`) |

- Use only these tokens. Do not invent `ebay_ad_rate` or `ebay_best_offer`.
- Experiment days come only from `windowFor(canonicalLever(token))`. Never hardcode 14 or 21.
- **0% ad means remove.** `normalizeBidPct` clamps bids to 2.0-100.0, so a 0% target is `remove_listing_ad`, never a 0 bid. Do not edit `normalizeBidPct`.

## Floor

- Profit per sale = price - landed CPI (`unit_cost` + supplier ship from `weight_g`) - FVF (13.25% + $0.40) - ad percent - one outbound label (`brainPriceFloor.ts`).
- **A negative-profit sale is always refused** (`negative_profit`). Missing cost, weight, or label refuses `floor_unknown`.
- Soft floor is about $2 profit. It is a flag, not a force, when the bundle profit passed in already clears.
- Best Offer auto-accept must sit on or above the floor (`auto_accept_below_floor`).

## Seatbelts (all fail closed)

- Kill switch `brain_settings.acts_enabled`, plus `act_type_enabled.ebay_price_act = true` and `daily_caps.ebay_price_act` set. Until Justin sets both, confirm refuses `act_type_disabled` / `daily_cap_unconfigured`. Unreadable settings refuse.
- Do-not-list: act only when `ebay_do_not_list === false`. A lookup error refuses. Never use the empty-on-error `loadEbayDoNotListProductIds` result as clearance.
- Daily caps: **$25** absolute price movement and **5** changed listings per day (ET). Past either, refuse.
- Backorder / hack-order SKUs are KK site only and are not marketplace-priced.

## Bounded auto: OFF

- `price_auto` is read-only and refuses every call. It needs **20 applied `ebay_price` acts with no undo** and the plan 09 settings auto flag on.
- No such flag exists in `brain_settings` today, so it returns `auto_not_configured`. Do not add columns to `brain_settings`.
- Even an eligible verdict refuses `auto_no_writer`. Auto is price only; ads and Best Offer stay confirm-each. No cron.

## Going live (gated)

- Phase 11 (owner go): apply `20270203_brain_act_log_price.sql` with `node scripts/supabase/brain-exec-sql.mjs --file ...` (never `supabase db push`), RLS audit, deploy `brain-safe-act` only with `supabase functions deploy brain-safe-act --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`, record 401s.
- Phase 12 (owner picks one listing and one lever): preview, confirm, read back, undo, read back. Smoke rows set `payload.is_test` true. Record both act ids in EVIDENCE.md. Touch no second listing.

## If something looks wrong

1. Turn the kill switch off (`acts_enabled = false`); every act then refuses.
2. Undo the act from the bell. If undo refuses because the live value drifted, fix it by hand in eBay Seller Hub; do not end the listing.
3. Log what happened in the decision row; do not DELETE `brain_decisions`.
