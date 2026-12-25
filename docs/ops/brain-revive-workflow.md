# Brain revive workflow: ops runbook

Plan: [`docs/plans/brain/08-revive-workflow`](../plans/brain/08-revive-workflow/README.md) · checklist: [`REVIVE-CHECKLIST.md`](../plans/brain/01-foundation/REVIVE-CHECKLIST.md) · learning loop: [`brain-learning-loop.md`](brain-learning-loop.md) · decisions: [`brain-decision-log.md`](brain-decision-log.md) · scores: [`brain-sku-score.md`](brain-sku-score.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) · channels: [`CHANNELS.md`](../plans/brain/01-foundation/CHANNELS.md)

Revive turns `REVIVE-CHECKLIST.md` into a per-SKU state machine on `brain_experiments`. It starts only on genuinely quiet, aged, in-stock eBay listings, tries one lever at a time, graduates a SKU the moment it sells again, and only after real effort builds a **proposal** to end the listing.

> **Humans end listings. Brain never does.** Revive never ends, withdraws, or deletes a listing or offer, and never calls `ebay-manage-listing` or any end/withdraw/delete action. `propose_end` is a bell proposal with a package of numbers. Justin (or a trusted, separately-approved Pulse act) decides and takes the listing down by hand.

## Moving parts

| Piece | Path | Role |
|---|---|---|
| Board view | `supabase/migrations/20261221_brain_revive_board.sql` | `public.v_brain_revive_board` (read-only view, zero new tables, zero `ALTER`). Applied only in gated Phase 8 via `brain-exec-sql.mjs` (never `supabase db push`). |
| Pure core | `supabase/functions/_shared/brainReviveCore.ts` | Checklist, landed CPI, eligibility, smart skips/holds, `resolveNextReviveAction`, `buildProposeEndPackage`, dedupe key, cooldown. Imports only `./brainExperimentCore.ts`; zero I/O; Node 24 runs it directly. |
| DB orchestrator | `supabase/functions/_shared/brainRevive.ts` (Phase 5) | Loads products/stock/sales/scores/experiments, calls the core, writes experiment rows, decisions, and `revive` bell rows. Exposes `runRevivePass`. |
| Entry point | `brain-ebay-pulse` `{"mode":"evaluate"}` (wired Phase 7, deployed Phase 9) | Runs `runRevivePass(service, { dryRun, includeTest, cap: 5 })` **after** `cancelStaleProposals` and `evaluateActiveExperiments`, before `runAllSensors`. Fail-open: a revive error is logged and returned as `revive_error`; it never rolls back experiments closed that night. `skip_revive: true` in the body skips it. Light job class; quiet nights write zero rows. |
| Tests / checks / rollback | `scripts/brain/brain-revive-selftest.mjs`, `scripts/supabase/brain-revive-selftest.sql`, `brain-revive-candidates.sql`, `brain-revive-check.sql`, `brain-revive-rollback.sql` | See [How to run things](#how-to-run-things). |

`sensorRevive` in `brainPulseSensors.ts` is untouched: its 30d "no sales" warning stays an early heads-up. The state machine below enforces the stricter 90d rules.

## Start gates (all must hold)

A SKU enters a new revive cycle only when **every** gate passes (`evaluateReviveEligibility`):

| Gate | Rule |
|---|---|
| Live on eBay | `products.ebay_status = 'active'` |
| Not do-not-list | `ebay_do_not_list === false` (fail-closed: null counts as do-not-list) |
| Not backorder | `site_only_backorder !== true` (read dynamically; column may not exist yet) |
| Listing age >= 90d | Plan 06 `ebayListingCreatedAt = GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, falling back to `products.created_at` when uncached. An old KK-site SKU newly listed on eBay still gets a full 90 quiet days. |
| In stock | `sellable_qty > 0`, `available_qty_nonneg` summed **by `product_id`** on `v_inventory_channel_sync_candidates` |
| Truly quiet | 0 non-cancelled eBay sales in 30d **and** 90d (`v_ebay_product_recent_sales` + `orders_raw`, excluding `refund_status = 'full'` with `cancelled_before_ship`) |
| Nothing open | No `proposed`/`active` experiment on the SKU, including an open operator `relaunch_week` row |

Protected from premature kill: `<90d` new listings, OOS SKUs, `ebay_do_not_list` SKUs, adult coins KK-0025 / KK-0034 / KK-0034B / KK-0054, backorder SKUs, and off-season seasonal SKUs (see the season hold). Sellable novelty coins KK-0067, KK-0069 and Lucky Set are ordinary listings.

**Ranking & cap:** eligible SKUs sort by `brain_sku_scores` `ebay` score `ASC NULLS LAST` (worst first, `sku ASC` tie-break; fail-open when scores are missing). At most **5** new actions per nightly pass.

**Cycle:** `policy_flags.revive_cycle_key` (`YYYY-MM-DD`) scopes every step since the SKU's last non-cancelled sale or `kept` experiment. `revive_step` is text `'1'`..`'8'`.

## The 8 levers (one at a time)

Order follows `REVIVE-CHECKLIST.md`. Each checklist token goes through `canonicalLever()` then `windowFor()` (Plan 07); Revive never hard-codes day counts. Step 3's `images` always maps to canonical `image`.

| Step | Checklist token | Canonical lever | Window (`windowFor`, default) | Skip / hold rule |
|---|---|---|---|---|
| 1 | `price` | `price` | 14–21d (21) | Skip `locked_2pack_price` for `KK-0016B`, `KK-0017B`, `KK-0059B`. Skip `below_cost_floor` when unit margin is < 0¢. Skip `cost_unknown` when landed CPI is unknown. |
| 2 | `bundle` | `bundle` | 14–21d (21) | Skip `already_virtual_bundle` when an active `inventory_bundle_rules` parent with `rule_type = 'virtual_bundle'` exists for the SKU. |
| 3 | `images` | `image` | 7–10d (10) | Always proposed as `light`; `policy_flags.act_usage_class = 'heavy'` notes that AI image generation is heavy usage. |
| 4 | `title` | `title` | 10–14d (14) | No skip. |
| 5 | `ads` | `ads` | 14–21d (21) | Any rate incl. 0% is eligible. At 0% ads, skip `no_margin_for_min_2pct_ad` only when the minimum 2% bid would push estimated net < 0¢ (or cost is unknown). Profitable 0% SKUs stay eligible. |
| 6 | `ship_offer` | `ship_offer` | 14–21d (21) | No skip. |
| 7 | `season` | `season` | none (stays `proposed`) | Reads `v_brain_sku_in_season` (fail-open). Untagged: skip `not_seasonal_sku`. In season and still quiet: skip `in_season_still_quiet`. Off-season: **hold** `proposed` with `next_action = 'keep_watching'` (no kill while out of season). |
| 8 | `supplier` | `supplier` | none (stays `proposed`) | Reads `reviews` joined `reviews.product_id = products.code` (TEXT code, not UUID; no PII). 0 reviews with `rating <= 2`: skip `no_quality_complaints`. Any: **hold** `proposed` with `next_action = 'ping_justin'`. |

Every skip is logged in `skips` as `{ step, lever, reason, at }`. "We tried nothing" is never silent.

**Landed CPI (unit discipline, mirrors `order_line_cpi_usd`):** `products.ebay_price_cents` is cents; `products.price` (KK site) is USD; `products.unit_cost` is raw supplier USD; `product_variants.unit_cost_override_cents` is all-in landed CPI cents. CPI = override cents when set, else `(unit_cost + order_supplier_ship_per_unit_usd(weight_g)) * 100`. Missing or zero cost = `cost_unknown`: Revive never invents a positive margin.

**Relaunch week:** nightly Revive always writes `relaunch_week = false` (strictly one lever). `relaunch_week` is a **boolean** column; an operator relaunch row is `relaunch_week = true` (ISO week in `policy_flags.relaunch_week_iso`). While it is open, single-lever proposals pause and stacked levers are recorded in `steps_log`.

## Graduation and pauses

**Graduate (win, `next_action = 'continue'`)**, checked first every night:
- any non-cancelled eBay sale in the last 30d (settled finance not required; a real sale is a win), or
- any step in the cycle reaches `status = 'kept'`.

The cycle ends immediately. A revived SKU is never marched toward `propose_end`.

**Pause (wait, no advance):**
- `out_of_stock`: `sellable_qty <= 0` mid-cycle. Stockouts never count against a listing.
- `step_open`: the current step is `proposed`/`active`.
- `open_relaunch_week`: an operator relaunch row is open.
- `keep_watching`: off-season `season` hold.
- `ping_justin`: bad-review `supplier` hold.
- `expiry_cooldown`: see below.

## Dismiss vs expiry

| Path | What happens | Effect on the cycle |
|---|---|---|
| **Bell Dismiss** (owner says no) | Plan 05 `20261209_brain_decisions_triggers.sql` moves the linked decision `proposed → dismissed` (`status_note = 'owner_dismiss'`). Plan 07's `20261220` `brain_decisions_experiment_unlock` trigger then cancels the linked `proposed` experiment (`closed_reason = 'decision_dismissed'`). | Revive logs `{ step, lever, reason: 'owner_dismissed', at }` in `skips`, counts it in `owner_dismissed_count`, and moves to the next lever the next night. |
| **14d Expiry** (nobody acted) | Decision expires; the unlock trigger cancels the experiment (`decision_expired` / `proposal_expired` / `aged_out`). `season`/`supplier` holds are **not** cancelled on expiry; they stay `proposed`. | 7-day cooldown, then the **same** step is retried, up to 2 retries. On a 3rd unacted expiry Revive logs `expired_unacted_max_retries` and advances, so a SKU never deadlocks while Justin is away. Expiries never count toward `tried_count` or `owner_dismissed_count`. |

`tried_count` counts steps that actually ran: `active`, `kept`, `reverted`, `inconclusive`.

## The "tried nothing" guard

After steps 1–8, with none open, Revive may propose an end **only** when `tried_count >= 1 || owner_dismissed_count >= 1`. If every step was a system skip or `expired_unacted_max_retries`, the result is `blocked_no_trials` (`next_action = 'keep_watching'`) and no `propose_end` is ever written.

## `propose_end`: package, idempotency, cooldown

When the guard passes, Revive stamps the cycle's latest `brain_experiments` row with `{ next_action: 'propose_end', skips: finalCycleSkips, package }` (trailing step 7–8 skips are preserved). The `package` holds:

- `sku`, `platform`, `cycle_key`, `tried_count`, `owner_dismissed_count`, `skipped_count`, `steps_log`
- `sellable_qty` and `restock_recommendation: 'stop_restocking'`
- `site_fire_sale_option`: KK-site-only 20%-off fire sale (`products.price` USD → cents, minus landed CPI and the Stripe fee 2.9% + 30¢) vs the ~$2 soft bar. `eligible: false` when `cost_unknown` or below the bar.
- `human_end_notice`: an explicit line that Brain never takes listings down; a human must do it manually.

It writes **one** decision (`lever = 'propose_end'`, `status = 'proposed'`) with the cycle-scoped idempotent key `dedupe_key = 'revive-propose-end:<sku>:<cycle>'`, plus **one** `action` bell row (`theme = 'revive'`). Re-running the 3 AM pass writes zero duplicates. If Justin dismisses a `propose_end`, a **30-day cooldown** blocks a new one for that SKU (`dismiss_cooldown`).

**Ending the listing is a human step.** Brain proposes; Justin (or a trusted, separately-approved Pulse act) ends it by hand on eBay. Nothing in Revive calls or imports `ebay-manage-listing`, `withdraw`, `delete_item`, `delete_offer`, or any end-listing API. Plans 14, 15, 16, and 29 (not Revive) are what flip a Revive `proposed` lever row to `active` and apply price/bundle/image/title/ad/shipping changes.

## Bell rows and test isolation

- Every step proposal and every `propose_end` emits one `revive` bell row carrying `decision_id`, so a bell Dismiss drives the state machine through the Plan 05 + 07 triggers.
- **Deep link:** `BELL_THEME_PAGES.revive` in `js/shared/adminNav.js` points to `/pages/admin/ebay-listings.html` today. **Plan 10 retargets it to `brain.html#revive`** when the Brain page's Revive tab ships. Revive does not edit `adminNav.js`.
- `brain_notifications` has no `is_test` column, so `is_test` smoke bell rows use `smoke-` `dedupe_key`s and `created_for_date = '2000-01-01'` and never show in Justin's live bell.

## `v_brain_revive_board` contract (Plan 10 & Plan 13)

`security_invoker = true` (admin-only `brain_experiments` RLS applies), `NOT is_test`, `PUBLIC`/`anon` revoked, `SELECT` granted to `authenticated` and `service_role`. One row per `(sku, platform)`: the latest step of the SKU's latest `revive_cycle_key` (`DISTINCT ON`, ordered by cycle key desc, numeric step desc, `created_at` desc).

| Column | Meaning |
|---|---|
| `sku`, `product_name`, `platform` | Identity (`products.code = brain_experiments.sku`) |
| `ebay_status`, `ebay_do_not_list` | Current product flags |
| `revive_cycle_key` | `policy_flags->>'revive_cycle_key'` |
| `current_step`, `current_lever`, `current_status`, `current_outcome` | Latest step row |
| `next_action` | `next_lever` / `continue` / `keep_watching` / `ping_justin` / `propose_end` |
| `tried_count` | Steps in `active`/`kept`/`reverted`/`inconclusive` within the cycle |
| `skipped_count`, `skips` | `jsonb_array_length(skips)` and the skip log |
| `package` | `propose_end` package (null until then) |
| `relaunch_week`, `decision_id`, `started_at`, `window_ends_at`, `updated_at` | Bookkeeping |

Consumers: Plan 10 `js/admin/brain/revive.js` (Revive tab) and Plan 13 (`stop_restocking` check). Rollback: `scripts/supabase/brain-revive-rollback.sql` (`DROP VIEW IF EXISTS public.v_brain_revive_board`).

## How to run things

All from the repo root on Justin's PC. SQL always goes through `brain-exec-sql.mjs`; **never** `supabase db push`. Never print `.env` or `bots.json`.

| What | Command | Pass signal |
|---|---|---|
| Node self-test (pure core) | `node scripts/brain/brain-revive-selftest.mjs` | exit `0` |
| Plan 07 self-test (run beside it after pulse edits) | `node scripts/brain/brain-experiment-selftest.mjs` | exit `0` |
| Apply board view (gated Phase 8 only) | `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20261221_brain_revive_board.sql` | no error |
| SQL self-test (rolled back) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-selftest.sql --expect-error brain_revive_selftest_passed` | `PASS: ... brain_revive_selftest_passed` |
| RLS / `security_invoker` / anon audit | `node scripts/supabase/brain-exec-sql.mjs --audit-rls --views v_brain_revive_board` | `RLS_AUDIT_PASSED` |
| Live candidates (read-only) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-candidates.sql --split` | count + sample codes; 0 do-not-list, 0 OOS, 0 `<90d` |
| Drift check (read-only) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-check.sql --split` | 0 revive rows on do-not-list SKUs, 0 zero-trial `propose_end`, 0 duplicate `propose_end` keys per cycle, 0 open steps on OOS SKUs |
| Dry-run preview (after deploy) | `node scripts/supabase/invoke-brain-pulse.mjs --mode evaluate --dry-run` | `revive` preview, <= 5 actions, worst score first, 0 rows written |
| Rollback view | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-revive-rollback.sql` | view dropped |

Deploy (gated Phase 9 only): `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never run `supabase functions download` in the repo root.

## Hard rules

- Never end, withdraw, or delete a listing. Humans end listings.
- Never start Revive on, or relist onto eBay, anything with `ebay_do_not_list`.
- Backorder / hack-order SKUs stay KK-site only and are never Revive candidates.
- One lever at a time per SKU (Plan 07 one-open-experiment index).
- No marketplace writes, spend, customer email, or push from Revive itself.
