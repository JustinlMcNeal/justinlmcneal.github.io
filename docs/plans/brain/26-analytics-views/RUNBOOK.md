# KK Brain analytics views: runbook

## Summary

This runbook covers the five analytics views, their grants, the `analytics_views` flag, what the compare means, and how to roll back to the old sensor queries. It was written in plan 26 phase 4. The code exists, but it has not been applied or deployed yet (phase 5 does that).

## Current Status

- [x] [DONE] Migration `supabase/migrations/20270241_brain_analytics_views.sql` written, NOT APPLIED (phase 2).
- [x] [DONE] Compare helper, sensor flag branch, `analytics_compare` / `analytics_flag` modes (phase 3, offline).
- [ ] [TODO] Apply, deploy, EXPLAIN, compare, flag; proofs in `EVIDENCE.md` (phase 5).
- [ ] [TODO] Scoped push and close (phase 6).

## Scope

| Piece | Where | What it does |
|---|---|---|
| Views | `20270241_brain_analytics_views.sql` | `v_brain_sku_velocity`, `v_brain_sku_profit_unit`, `v_brain_listing_health`, `v_brain_sku_cover`, `v_brain_sku_ads` |
| SQL checks | `scripts/supabase/brain-analytics-views-selftest.sql`, `brain-analytics-views-check.sql` | Rolled-back selftest (ends `brain_analytics_views_selftest_passed`) and a SELECT-only check |
| Compare helper | `supabase/functions/_shared/brainAnalyticsCompare.ts` | Flag read/write, old-vs-new item diff, `decideFlagChange` |
| Sensors | `supabase/functions/_shared/brainPulseSensors.ts` | Old queries by default; views only when the flag is exactly true |
| Modes | `brain-ebay-pulse` `analytics_compare`, `analytics_flag` | Compare (read-only) and flag read/set |
| Offline selftest | `scripts/brain/26-analytics-views-selftest.mjs` | Node selftest for the helper and branch |

## Out of Scope

- No new Edge function and no new cron.
- No change to existing views (`v_brain_sku_scores_heat`, plan 33 market views, plan 43 score views) or score reads.
- No marketplace calls or writes.

## Views and rules

| View | Gives |
|---|---|
| `v_brain_sku_velocity` | Per-SKU units sold (for example `ebay_units_7d`, `ebay_units_30d`) |
| `v_brain_sku_profit_unit` | Profit per unit from settled profit only (`complete` or `estimated_no_ad_fee`), single-SKU orders |
| `v_brain_listing_health` | Listing-health inputs; rows only when `ebay_do_not_list` is exactly false |
| `v_brain_sku_cover` | Stock and days of cover |
| `v_brain_sku_ads` | Ad spend versus contribution |

- Every view is `security_invoker = true`, so callers see only what their own RLS allows.
- Marketplace-facing views keep a row only when `ebay_do_not_list` is exactly false. A read error never becomes "none flagged".

## Grants

- Each view runs `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, then `GRANT SELECT` to `authenticated` and `service_role`.
- Expected audit result: anon denied; authenticated has SELECT only (no INSERT, UPDATE, DELETE); `security_invoker` set on all five.

## Flag

- Key: `brain_settings.act_type_enabled.analytics_views` (row `id = 1`). The migration seeds it `false` only when missing.
- Sensors read the views **only** when the value is exactly boolean `true`. Missing, `false`, `"true"`, `null`, or an unreadable settings row all keep the old queries.

## Compare

Call `brain-ebay-pulse` with admin JWT or the exact service key (cron gets 403):

| Request body | Result |
|---|---|
| `{ "mode": "analytics_compare" }` | Read-only. Runs each paired sensor with the old query and with the view, diffs the items, returns `compare` with `ok` and `zero`. Writes nothing. |
| `{ "mode": "analytics_flag" }` | Reads the current flag state. |
| `{ "mode": "analytics_flag", "enable": true }` | Runs a fresh compare; turns the flag on only when it has no errors and the diff is zero. |
| `{ "mode": "analytics_flag", "enable": false }` | Always allowed. Turns the flag off. |

- `zero: true` means old and new produced the same items for every paired sensor. Only then is the views path safe.
- Refusal reasons: `compare_missing`, `compare_errors`, `compare_diff_nonzero`.
- `dry_run` means zero writes.

## Rollback

1. Turn the flag off: `{ "mode": "analytics_flag", "enable": false }`. Sensors go back to the old queries on the next pulse. Nothing else changes.
2. If the endpoint is down, set `act_type_enabled.analytics_views` to `false` in `brain_settings` id 1 through `node scripts/supabase/brain-exec-sql.mjs`.
3. The views are additive and nothing else reads them, so they can stay in place. Drop them only if a later plan says to.

## Running SQL

- SQL only through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`.
- Deploy: `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (`--use-api` on 502).
