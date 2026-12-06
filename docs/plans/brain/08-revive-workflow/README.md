# KK Brain — revive workflow

**Goal:** Turn `REVIVE-CHECKLIST.md` into a per-SKU state machine on `brain_experiments`: when to start, which lever is next, logged skips, and a propose-end package a human can act on.

**Done when:** `supabase/functions/_shared/brainRevive.ts` encodes the checklist order; do-not-list SKUs are skipped and the skip is in `skips`; a 30-day-quiet SKU that still sold inside 90 days does not start; propose-end builds the checklist package and does not call any end-listing API; `deno test` for the fixture file passes; a read-only candidate count is written in this README; the runbook says live behavior waits for a later `brain-ebay-pulse` deploy.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** none

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · checklist [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · experiments [`../07-learning-loop/README.md`](../07-learning-loop/README.md)

## Why

Pulse already warns when an active eBay listing has no sale in 30 days (`sensorRevive`). The checklist says that warning is not an end. This plan is the ordered trial: one lever, log skips, and only then a propose-end package. Ending the listing stays a person.

## Not this plan

- Applying price, ads, images, titles, bundles, or shipping changes (plans 14-16). Levers here are proposals.
- A migration or a new table. Required columns are part of plan 07 (`revive_step`, `skips`, `next_action`, `relaunch_week`, `package`). If they are missing, stop. Do not add a gated apply to this plan.
- A deploy, a cron, or a marketplace write. ENDGAME's gate for this plan is none (code). The evaluate-mode edit is source only until some later deploy of `brain-ebay-pulse`.
- Rewriting `sensorRevive`. The bell can still mention 30-day silence. The state machine will not start until 90 days are quiet too.
- Auto-end, do-not-list relist, or putting a site-only backorder SKU on a marketplace.
- Guessing a backorder flag. No such column exists in migrations.

## Decisions / Locked

| Topic | Decision |
|---|---|
| Promote | Plan 07 Status must start with Done, and its experiments migration must already contain the revive columns, before phase 1 marks this plan Active. |
| Shape | Pure functions in `_shared/brainRevive.ts`, called from `mode:"evaluate"` in source. No new function. |
| Start | Active eBay product (`ebay_status = active`), `ebay_do_not_list` exactly false, no sale in `v_ebay_product_recent_sales` for 30 days AND none for 90 days. CTR crash is not a trigger (unwired). Order-level soft profit is not a per-SKU trigger. |
| Open row | Start inserts `status = proposed`, not `active`. The window clock belongs to plan 07 and starts only when an act plan flips the row to `active`. A proposal that nobody approves does not advance to the next lever. |
| Order | Price, bundle, images, title, ads, ship/offer, season, supplier. Same order as REVIVE-CHECKLIST.md. |
| One lever | The next lever is proposed only when the previous open row is finished (`kept` / `reverted` / `inconclusive`) or skipped. Relaunch-week is one `relaunch` package, not eight open rows. |
| Skips | Inapplicable levers append to `skips` (`lever`, `reason`, `at`). Examples: ads already 0% is not a skip by itself; a do-not-list SKU skips the whole checklist with reason `ebay_do_not_list`. "We tried nothing" is not a valid propose-end. |
| Images | Image lever may be proposed. It is heavy usage (USAGE.md) and stays a proposal. No image API. |
| Supplier | Skip to "ping Justin" (`next_action = ping_justin`). Do not start a supplier experiment window. |
| Propose-end | Allowed only when every applicable lever is skipped or finished and no row is `proposed` or `active`. Package fields from the checklist: SKU, platform, log summary, stock left, restock note (usually stop restocking), site-only fire-sale note, and the line that a human ends the listing. Decision `lever = propose_end`, status `proposed`. |
| Never auto-end | No call to `ebay-manage-listing`, no end body, no qty write. Grep of `brainRevive.ts` must show no listing-end function name. |
| Do-not-list | Fail closed. Flag not exactly false -> skip, log it, no proposal. |
| Backorder | `isSiteOnlyBackorder` is true only when the caller passes `policy_flags.site_only_backorder === true`. No column exists today, so nothing is excluded that way until plan 17 or the owner names a code. Do not mark every SKU skipped. |
| Cap | At most 5 new revive proposals per evaluate pass (same cap as `REVIVE_EMAIL_CAP` in the sensor). Extra SKUs wait. |
| Decision log | Every proposal, skip summary, and propose-end goes through `brainLog.ts` with `usage_class` `light`. |
| Job class | The machine is **light**. It does not run a model. |

## Grounded now (phase 1 re-checks)

- REVIVE-CHECKLIST.md is the order, the result-log shape, and the never-auto-end rule.
- `sensorRevive` selects active products with `ebay_do_not_list = false` and drops codes that appear in `v_ebay_product_recent_sales` since 30 days ago. It does not check 90 days. This plan does not edit that sensor.
- `products.ebay_do_not_list` exists (`20260913`). Grep of `supabase/migrations` found no `backorder` column.
- Sales dates come from `v_ebay_product_recent_sales.sold_at`.
- Plan 07 owns the table. This plan refuses to ship SQL.

## Constraints

- Shared files this plan touches: new `supabase/functions/_shared/brainRevive.ts`, new `supabase/functions/_shared/brainRevive.test.ts`, and `supabase/functions/brain-ebay-pulse/index.ts` (source edit only). It does not touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not edit `brain-ebay-pulse` beside another open plan. 07 must be Done.
- No migration, no `config.toml` change, no cron file, no deploy phase.
- A later deploy of `brain-ebay-pulse` (not this plan) is what makes the wire live. Say that in the runbook. Do not deploy here.

## Open owner questions

No ENDGAME open-decision row for plan 08.

| Question | Default if you shrug |
|---|---|
| Require 90 quiet days for every 30-day-quiet SKU, or only for a season list? | Every 30-day-quiet SKU must also be quiet for 90 days before a revive starts. There is no season column. |
| Which SKUs are site-only backorder until plan 17 adds a flag? | None named. Exclude only `ebay_do_not_list`, plus a SKU whose caller payload sets `site_only_backorder` true. |
| Redeploy `brain-ebay-pulse` at the end of this plan? | No. ENDGAME gate is none (code). Live revive waits for the next deploy of that function. |
| Change `sensorRevive` to 90 days in this plan? | No. Leave the bell. The state machine is the stricter check. |

## Parallel chats

ENDGAME says 08 may run beside 09 (different files). It may not run beside a plan that is editing `brain-ebay-pulse`. Phase 6 is the only phase that touches that file, and it is `solo`.

```text
OK:   08 beside 09, as long as phase 6 is not paired with a 09 edit of brain-ebay-pulse (09 does not own that file)
NOT:  phase 6 beside any other brain-ebay-pulse chat; a migration or a deploy in this plan
```

## How to execute

1. Wait until plan 07 is Done and the revive columns exist. Leave **Auto-chain** off until you promote.
2. Chat slug: `Do KK brain/revive-workflow phase N`.
3. Every phase writes files or runs a read-only SELECT. None apply, deploy, or call a marketplace.
4. Close marks this README, both plan indexes, and the roadmap row Done. It does not deploy.
