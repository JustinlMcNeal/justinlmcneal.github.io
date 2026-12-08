# KK Brain — revive workflow

**Goal:** Turn `REVIVE-CHECKLIST.md` into a live, self-healing per-SKU state machine on `brain_experiments` — starting only on genuinely 90-day-quiet, aged, in-stock listings, graduating immediately when a SKU revives, walking applicable levers one at a time, and building an idempotent human `propose_end` package only after real effort.

**Done when:** `v_brain_revive_board` is live (`security_invoker = true`, `NOT is_test`, anon revoked); `_shared/brainReviveCore.ts` passes `node scripts/brain/brain-revive-selftest.mjs` and `brain-revive-selftest.sql` passes on live; `mode:"evaluate"` on deployed `brain-ebay-pulse` runs `runRevivePass` after closing due experiments (capped at 5 actions/night, worst SKU score first); `<90d` new listings, OOS SKUs, `ebay_do_not_list` SKUs, and off-season seasonal SKUs are protected from premature kill; `kept` experiments or fresh sales graduate the SKU immediately (`continue`); `propose_end` is idempotent per revive cycle, blocked when 0 levers were tried/dismissed, and never calls any end-listing API; `EVIDENCE.md` records live 90d candidate counts, `dry_run` preview, and synthetic `is_test` smoke proof.

**Status:** Done (2026-12-07)

**Auto-chain:** off

**Auto-run-gated:** on

**Gated phases:** 8, 9, 10

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · checklist [`../01-foundation/REVIVE-CHECKLIST.md`](../01-foundation/REVIVE-CHECKLIST.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · scores [`../06-sku-score/README.md`](../06-sku-score/README.md) · experiments [`../07-learning-loop/README.md`](../07-learning-loop/README.md)

## Why

`sensorRevive` warns when an active eBay listing has 0 sales in 30 days, but a warning is not an obituary. `REVIVE-CHECKLIST.md` requires trying ordered levers one at a time, logging skips, and proposing an end (with stop-restock + site fire-sale math) only after real trials fail — while keeping listing removal strictly human.

## What the 2026-12-07 audit fixed

| Gap in the first draft | Fix in this version |
|---|---|
| `Gated phases: none` left edits to `brain-ebay-pulse/index.ts` **undeployed and untested**, leaving Plan 10's Revive tab empty and planting untested code for Plan 09's deploy. | Added gated phases 8–10 (apply read-only `v_brain_revive_board`, deploy `brain-ebay-pulse`, run live `dry_run` + `is_test` smoke into `EVIDENCE.md`) per `ENDGAME.md` ("Gate cells are floors, not ceilings"). |
| Required `deno check` / `deno test` (Deno is not installed locally) and put a live DB query in worker Phase 8, stalling `next.ps1`. | Split pure `_shared/brainReviveCore.ts` (imports only `./brainExperimentCore.ts`, erasable TS, tested via `node scripts/brain/brain-revive-selftest.mjs`) from `_shared/brainRevive.ts`. Moved live candidate query to Gated Phase 8. |
| **New-listing infanticide & OOS false revives:** a 1-day-old listing or sold-out SKU (`sellable_qty = 0`) has 0 sales in 90d and got pushed into Revive! | Start requires `listing_age_days >= 90` on Plan 06's `ebayListingCreatedAt` = `GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))` (fallback `products.created_at` when uncached) AND `sellable_qty > 0` (summed by `product_id` on `v_inventory_channel_sync_candidates`). Mid-cycle stockouts pause (`out_of_stock`) instead of marching to `propose_end`. |
| **Forgot the WIN exit:** treated `kept` as "finished → propose next lever → eventually `propose_end`", trying to kill listings that already revived! | Any `kept` step or non-cancelled eBay sale in 30d **graduates** the SKU immediately (`next_action = 'continue'`). |
| **Nightly `propose_end` spam & unseen-expiry burn:** once Steps 1–8 finished, every 3 AM run emitted a duplicate `propose_end`, and 14-day ignored proposals could burn all 8 steps while the owner was away. | `propose_end` uses cycle-scoped idempotent `dedupe_key = 'revive-propose-end:<sku>:<cycle>'` + 30d dismiss cooldown. Bell **Dismiss** logs `owner_dismissed` and advances; 14d **Expiry** holds 7d and retries the same step (up to 2x). Zero trials + zero owner dismissals (`blocked_no_trials`) can never emit `propose_end`. |
| Vague skip logic & silent proposals (no bell rows until Plan 10, no view for Plan 10's `revive.js`). | Grounded per-lever skip/hold rules (locked 2-packs, virtual bundles via `rule_type = 'virtual_bundle'`, 2% min ad margin, seasonal off-season `keep_watching` hold, bad-review `ping_justin` hold), linked `revive` bell rows so bell Dismiss advances the state machine via Plan 05+07 triggers, and added `v_brain_revive_board` for Plans 10 & 13. |
| Gated phases waited on Cursor Auto; PROMPTS chained via `next.ps1 -Send`; checklist step `images` vs Plan 07 canonical `image`; `reviews.product_id` join ambiguous. | `**Auto-run-gated:** on` (Smojo runs 8–10 via local CLI); every phase uses `mark-phase.ps1 -Chain`; checklist step 3 calls `canonicalLever('images')` → `image` + `windowFor('image')`; `reviews.product_id` joins `products.code` (TEXT code, not UUID). |

## Not this plan

- Applying price, bundle, image, title, ad, or shipping writes on eBay (plans 14, 15, 16, 29 flip Revive's `proposed` row to `active`).
- Creating new tables or altering `brain_experiments` / `products` (`20261221_brain_revive_board.sql` is a read-only view over Plan 07's columns).
- Rewriting `sensorRevive` in `brainPulseSensors.ts` (30d warning stays as early heads-up; state machine enforces 90d).
- Auto-ending listings (`ebay-manage-listing`, `withdraw`, `delete_item`, `delete_offer` are strictly forbidden).

## Decisions / Locked

| Topic | Decision |
|---|---|
| Promote | Plan `07-learning-loop` Status must start with `Done`, with revive columns live on `brain_experiments`. |
| View only | `20261221_brain_revive_board.sql` adds `public.v_brain_revive_board` (`security_invoker = true`, `NOT is_test`, anon revoked): `DISTINCT ON (sku, platform)` for the SKU's latest `revive_cycle_key`, exposing `sku, product_name, platform, ebay_status, ebay_do_not_list, revive_cycle_key, current_step, current_lever, current_status, current_outcome, next_action, tried_count, skipped_count, skips, package, relaunch_week, decision_id, started_at, window_ends_at, updated_at` for Plan 10 (`js/admin/brain/revive.js`) and Plan 13 (`stop_restocking` check). Zero new tables or column alters. |
| Start gates | `products.ebay_status = 'active'`, fail-closed `ebay_do_not_list === false`, dynamic `site_only_backorder !== true`, listing age `>= 90d` via Plan 06 `ebayListingCreatedAt` (`GREATEST(products.created_at, MIN(ebay_listing_inventory_cache.created_at))`, fallback `products.created_at` when uncached — so older KK-site SKUs newly listed on eBay still get a full 90d quiet window before Revive starts), `sellable_qty > 0` (summed by `product_id` on `v_inventory_channel_sync_candidates`), `0` non-cancelled sales in 30d AND 90d (`v_ebay_product_recent_sales` + `orders_raw` excluding `cancelled_before_ship`), and no open (`proposed`/`active`, incl. `relaunch_week`) experiment on the SKU. |
| Cycle, ranking & `relaunch_week` | `revive_cycle_key` (`YYYY-MM-DD` in `policy_flags`) scopes all steps since the SKU's last non-cancelled sale or `kept` experiment. Eligible SKUs sort by `brain_sku_scores` `ebay` score `ASC NULLS LAST` (`sku ASC` tie-break; fail-open when scores absent), capped at **5** new actions per nightly pass. Nightly Revive always sets `relaunch_week = null` (strict 1 lever at a time); an explicit operator `relaunch_week` (`YYYY-Www`) row pauses single-lever proposals while open and records stacked levers in `steps_log`. |
| Ordered levers & landed CPI | Checklist order `1: price`, `2: bundle`, `3: images`, `4: title`, `5: ads`, `6: ship_offer`, `7: season`, `8: supplier` — step 3 always goes through `canonicalLever('images')` → `image` and `windowFor('image')` (Plan 07 alias map; never duplicate day counts). Exact unit discipline (`20260822_update_order_summary_landed_cpi.sql`): `products.ebay_price_cents` is cents, `products.price` (KK site) is USD, `products.unit_cost` is raw supplier USD, and `product_variants.unit_cost_override_cents` is all-in landed CPI cents (`order_line_cpi_usd`: override cents when set, else `(unit_cost + order_supplier_ship_per_unit_usd(weight_g)) * 100`). Missing/zero cost => `cost_unknown` fail-safe (never invent positive margin). |
| Graduate & pause | **Graduate (`next_action = 'continue'`):** any non-cancelled 30d sale or `status = 'kept'` ends the cycle immediately (win!). **Pause:** `sellable_qty <= 0` mid-cycle pauses (`out_of_stock`); open `proposed`/`active` row waits; off-season `season` holds (`keep_watching`); bad-review `supplier` holds (`ping_justin`). Sale graduation does **not** require settled finance (a real sale is a win); cancel filter still applies. |
| Dismiss vs expiry | Bell **Dismiss** path: Plan 05 `20261209_brain_decisions_triggers.sql` moves the linked decision to `dismissed`; Plan 07 `20261220` experiment-unlock trigger then moves the linked `proposed` experiment to `cancelled`. Revive treats that as `decision_dismissed`/`owner_dismiss`, appends `{ step, lever, reason: 'owner_dismissed', at }` to `skips`, and advances next night. 14d **Expiry** (`decision_expired`/`proposal_expired`/`aged_out`) waits 7d and retries the same step up to 2x; on a 3rd unacted expiry it logs `expired_unacted_max_retries` in `skips` and advances so a SKU never deadlocks, without counting toward `tried_count` or `owner_dismissed_count`. |
| Smart skips & holds | `price`: skip `locked_2pack_price` (`KK-0016B`, `KK-0017B`, `KK-0059B`) or `below_cost_floor` (`<0¢` room). `bundle`: skip `already_virtual_bundle` when `inventory_bundle_rules.rule_type = 'virtual_bundle'` parent exists for the SKU. `images`→`image`: propose `light` (`policy_flags.act_usage_class = 'heavy'` note for AI gen). `ads`: `0%` is eligible unless landed-CPI margin cannot absorb min `2%` bid (`no_margin_for_min_2pct_ad`). `season`: read `v_brain_sku_in_season` fail-open — skip `not_seasonal_sku` if untagged, skip `in_season_still_quiet` if in window, else hold `proposed` (`keep_watching`) while off-season. `supplier`: read `reviews` joined on `reviews.product_id = products.code` (`rating <= 2`, zero PII) — skip `no_quality_complaints` if `0`, else hold `proposed` (`ping_justin`). |
| `propose_end` & anti-spam | Allowed only when Steps 1–8 have none open and **`tried_count >= 1 || owner_dismissed_count >= 1`** (system skips / `expired_unacted_max_retries` alone => `blocked_no_trials`). Stamps `{ next_action: 'propose_end', skips: finalCycleSkips, package }` (preserving trailing Steps 7–8 skips, `steps_log`, `sellable_qty`, `stop_restocking`, KK site 20%-off `site_fire_sale_option` vs ~$2 soft bar with `eligible: false` when `cost_unknown`, and explicit human-end notice) on the cycle's latest `brain_experiments` row; writes 1 idempotent decision (`dedupe_key = 'revive-propose-end:<sku>:<cycle>'`, `lever = 'propose_end'`, `status = 'proposed'`) + 1 `action` bell row (`theme = 'revive'`). Respects a 30-day dismiss cooldown. |
| Bell link, test isolation & never-end | Every step proposal and `propose_end` emits 1 `revive` bell row with `decision_id` (`BELL_THEME_PAGES.revive` -> `/pages/admin/ebay-listings.html` today; Plan 10 retargets it to `brain.html#revive`). Because `brain_notifications` has no `is_test` column, `is_test` smoke bell rows use `smoke-` `dedupe_key`s and `created_for_date = '2000-01-01'` so synthetic rows never appear in Justin's live bell. Zero calls or imports to `ebay-manage-listing` or end/withdraw/delete actions anywhere. |
| Isolation & class | **Light** job class. Runs inside `mode:"evaluate"` **after** `evaluateActiveExperiments` and fails open so a revive error never rolls back closed experiments. Quiet nights write zero rows. |

## Constraints & Security callouts

- **Shared files touched:** `supabase/functions/brain-ebay-pulse/index.ts`, new `_shared/brainReviveCore.ts` and `_shared/brainRevive.ts`, `supabase/migrations/20261221_brain_revive_board.sql`, `scripts/brain/brain-revive-selftest.mjs`, `scripts/supabase/brain-revive-*.sql`, and `docs/ops/brain-revive-workflow.md`. Does **not** touch `js/shared/adminNav.js`, `brainPulseSensors.ts`, `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.
- **RLS:** View sets `security_invoker = true`, revoke `PUBLIC`/`anon`, grant `authenticated`/`service_role` `SELECT`.
- **Rollout order (gated, `Auto-run-gated: on`):** apply board view + rolled-back SQL self-test + RLS/anon audit + live candidates (8) → deploy + 401 + cron `auto_revert:false` check (9) → live dry-run + `is_test` smoke (10). Workers run Phases 1–7 first, then Smojo executes Phases 8–10 strictly sequentially (`solo`) under owner standing go (2026-12-07: internal DB/Edge/cron only; zero marketplace writes, zero spend, zero email/push, zero push to `main`).
- Do not run Phase 7 or 9 beside any plan editing `brain-ebay-pulse` (safe beside Plan 09 except during their pulse edit/deploy).

## Parallel chats

```text
OK:   Wave 3 (Parallel A): phases 3 + 4 together (2 separate chats)
OK:   Wave 4 (Parallel B): phases 5 + 6 together (2 separate chats)
OK:   Beside plan 09 EXCEPT during phases 7 and 9 (brain-ebay-pulse edit/deploy)
NOT:  solo phases beside anything; editing brain-ebay-pulse beside another plan; any end-listing call
```

## How to execute

1. Wait until `07-learning-loop` is `Done`. Leave **Auto-chain** off until promoted.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 08-revive-workflow"`. Smojo verifies 07 is `Done` and no shared-file plan is `Active`, sets `**Status:** Done (2026-12-07)`, `**Auto-chain:** off`, and `**Auto-run-gated:** on` across this README and indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/revive-workflow phase N` (one phase per chat; parallel Waves 3 & 4 update `PHASES.md` atomically via `mark-phase.ps1`).
4. Phases 1–7 write docs, SQL, shared code, and offline Node self-tests; Phases 8–10 run sequentially (`solo`) using `scripts/supabase/brain-exec-sql.mjs`, `scripts/supabase/invoke-brain-pulse.mjs`, and `supabase functions deploy`, recording live proofs in `EVIDENCE.md`.
5. Phase 11 sets Status `Done (YYYY-MM-DD)` and `**Auto-chain:** off` here, plus `Done (YYYY-MM-DD)` in `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#08-revive-workflow`](../INSPIRATION.md#08-revive-workflow). Sources: [`../inspiration/`](../inspiration/).


## Phase 1 findings

Recorded 2026-12-07 by Smojo (read-only repo inspection; zero SQL applied, zero deploys, zero eBay calls).

- **Gate:** `07-learning-loop` README Status = `Done (2026-12-07)` → promote allowed. This README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md` already show `Active`; `**Auto-chain:** off` and `**Auto-run-gated:** on` preserved. No other brain plan README is `Active`.
- **Plan 07 columns (`20261220_brain_experiments.sql`):** `relaunch_week`, `package` (jsonb), `revive_step`, `skips` (jsonb default `[]`), `next_action`, `policy_flags` (jsonb default `{}`), `change_text`, `is_test`, `decision_id`, `started_at`, `window_ends_at`, `updated_at` all present. Partial unique index allows one open (`proposed`/`active`) real experiment per SKU (`NOT is_test`).
- **Type drift to honor in Phases 2–5 (no ALTER allowed):**
  - `relaunch_week` is **boolean NOT NULL DEFAULT false**, not a `YYYY-Www` text. Nightly Revive writes `false` (not `null`); an operator relaunch row is `relaunch_week = true` and the ISO week, if needed, goes in `policy_flags.relaunch_week_iso`. View filter `relaunch_week IS NOT NULL` is always true → Phase 2 must use `relaunch_week = true`.
  - `revive_step` is **text**, so `COALESCE(revive_step, 0)` fails; Phase 2 should order by `COALESCE(NULLIF(revive_step, '')::int, 0)` (core writes step numbers as text `'1'..'8'`).
- **Guard (`brain_experiments_guard`):** `season`/`supplier` can never go `active` (hold as `proposed`); `supplier` defaults `next_action = 'ping_justin'`; `lever = 'relaunch'` requires `relaunch_week = true` + `package`; status/outcome pairing enforced.
- **Dismiss path split confirmed:** Plan 05 `20261209_brain_decisions_triggers.sql` `brain_notifications_owner_move` (bell `dismissed_at` set → decision `proposed → dismissed`, `status_note = 'owner_dismiss'`). Plan 07 `brain_decisions_experiment_unlock` (AFTER UPDATE OF status) then cancels the linked `proposed` experiment with `closed_reason = 'decision_dismissed'`; on decision `expired` it cancels with `decision_expired` **except** `season`/`supplier` levers (those stay `proposed` holds). Unlock trigger never raises.
- **Exports:** `_shared/brainExperimentCore.ts` exports `canonicalLever`, `windowFor`, `LEVER_ALIASES` (`images: "image"`), `isCancelledBeforeShip`, `netProfitCents`, `eligibleOrders`. `_shared/brainExperiment.ts` re-exports core + `cancelStaleProposals`, `evaluateActiveExperiments`, `proposeExperiment`, `loadSellableByProductId`, `loadSkuScores`, `OPEN_STATUSES`. `_shared/brainLogCore.ts` exports `validateDecisionInsert`.
- **`brain-ebay-pulse/index.ts`:** `mode:"evaluate"` block runs `cancelStaleProposals` then `evaluateActiveExperiments` and returns before `runAllSensors` — the Phase 7 insertion point for `runRevivePass`.
- **`sensorRevive`** lives in `brainPulseSensors.ts` (read only; not edited).
- **Reviews:** `20260226_create_reviews.sql` `reviews.product_id TEXT` = product code (`KK-XXXX`), indexed → join `reviews.product_id = products.code`.
- **Bundles:** `inventory_bundle_rules.rule_type` text default `'virtual_bundle'`, CHECK in (`virtual_bundle`, `separate_stocked`) (`20260920_inventory_phase10a_bundle_preview.sql`).
- **Listing age inputs:** `ebay_listing_inventory_cache.created_at timestamptz NOT NULL` (`20260906_inventory_phase7d_ebay_cache.sql`) + `products.created_at`; Plan 06 README documents the GREATEST rule.
- **`products.site_only_backorder`:** **does not exist** in any migration yet → Phase 5 must read it dynamically (`row.site_only_backorder === true` on `select("*")`).
- **Migration prefix `20261221`:** unused (no file, not tracked in git).


## Phase 8 live candidates

Recorded 2026-12-07 by Smojo (details in [`EVIDENCE.md`](EVIDENCE.md)). `v_brain_revive_board` applied live; self-test `brain_revive_selftest_passed`; `RLS_AUDIT_PASSED`.

- **Live 90d-quiet, in-stock, aged candidates: 11** — KK-0039 (worst, score 25.91), KK_0064, KK_0066, KK-0008, KK-0010, KK-0028, KK-0032, KK-0059, KK-0001, KK-0002, KK-0006.
- Confirmed **0** `ebay_do_not_list`, **0** OOS (`sellable_qty` 1–30), **0** `<90d`-new by GREATEST age (min 172d), all 0 sales in 30d/90d.
