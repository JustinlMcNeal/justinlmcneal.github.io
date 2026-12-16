# Plan 65 runbook — true $2 profit floor

Ops copy: [`docs/ops/true-profit-floor.md`](../../../ops/true-profit-floor.md). Audit: [`FLOOR-AUDIT.md`](FLOOR-AUDIT.md). Evidence: [`EVIDENCE.md`](EVIDENCE.md).

## What changed

The hard floor on automatic writes is conservative landed CPI + conservative label + eBay FVF / ad rate (or site card fee) + `max($2, 10% landed)`. Under-floor listings raise inside plan 54 caps. Thin profit holds price. eBay scoring waits until the label cost is known.

## Inputs

- Landed: max of product CPI and active variant override CPI.
- Label: max of weight-tier estimate, paid-label average, and last paid label. `$0` paid labels ignored.
- Missing cost or label refuses the write.

## Raise and hold

- Under floor: raise, step min(10%, distance).
- At or above floor with profit per unit under $2: hold.
- Never lower because units are 0 or profit is thin.
- After a raise, keep the floor price. Use ads, multi-buy, 2-pack, title, or photo first.

## Caps

Price 3/day, nightly 3, 10% move, one lever, 14-day churn, one open experiment. Frozen coins, do-not-list, and backorder stay refused. Leave KK-0059 alone while its experiment is open.

## Scoring

`complete` with label $0 is `label_pending`. Keep is blocked on negative labeled profit per unit.

## Dry run

`node scripts/supabase/invoke-brain-pulse.mjs --mode price_offer_optimize --dry-run`

Written must stay 0. Unauthenticated `price_auto_apply` returns 401.

## Rollback

1. Flags off: `ebay_price_optimize_auto`, `ebay_ads_optimize_auto`, `ebay_best_offer_optimize_auto`, `site_price_optimize_auto`.
2. Restore a trial: `price_auto_apply` `{ action: "restore", trial_id }` when the live value still equals ours.
3. Redeploy the previous `brain-safe-act` and `brain-ebay-pulse` builds if needed, keeping `verify_jwt` false.
4. No SQL to roll back.

## Plan 63

Do not edit `brain-ebay-pulse` or `brain-safe-act` in both plans at the same time. Plan 63 already deployed those functions. A later plan 63 push must keep plan 65 hunks. Plan 65 scoped push leaves plan 63 files unpushed.
