# KK Brain — restock raise acts

**Goal:** After admin stock rises, propose raising eBay quantity (and virtual-bundle quantity) one listing at a time, with before/after, undo, a cap, and a kill switch. Ended listings get a relist-or-leave proposal. Do-not-list and site-only backorder never move.

**Done when:** A view lists raise candidates; `brain-safe-act` can preview, confirm, and undo act type `ebay_qty_raise` and still refuses raises on the old lower path; `ebay_qty_raise` and `ebay_relist` are false in `brain_settings` after the smoke; one Justin-picked listing was raised and undone on live eBay; a do-not-list preview and an ended-listing preview did not call `relist-ebay-from-product`; `EVIDENCE.md` has the act ids.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14
**Auto-run-gated:** off

Phase 12 pushes admin files to main, and phase 13 raises live eBay qty.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../04-safe-acts/`](../04-safe-acts/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../13-restock-parcel/`](../13-restock-parcel/) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md)

## Why

Plan 04 only lowers. In `brain-safe-act`, `afterQty > cache` returns `raise_not_allowed (restock sync is propose-only)`, and confirm treats live qty already at or below the target as a no-op. The push itself is `sync-ebay-inventory-quantity` (`mode` `update_qty` or `variation_child_update_qty`), which sets the listing to sellable qty and is not lower-only. Undo already uses `processEbayQuantityPatches` with an explicit `targetQty`. This plan adds the raise side on that same pattern. The bell today summarizes raises as `stock-raise-summary` and does not confirm them.

## Not this plan

- Lower-only qty (plan 04). Do not weaken that path.
- Placing a supplier order (plan 13 proposes; this plan does not).
- Carrier tracking. No tracking column exists on `parcel_imports`. "Arrived" here means `status = approved` and `inventory_received_at` is null. Delivered-but-not-received waits for plan 31's view.
- Auto-relist. Ended listings are a proposal. `relist-ebay-from-product` and `relist-ebay-variation-group` stay unused while `ebay_relist` is false.
- Ending a listing, price, ads, or titles.
- A new edge function.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 04, 09, and 13 Done. Phase 1 stops if `brain_settings` or the lower-only act is missing. |
| Stock | Admin sellable qty from `v_inventory_channel_sync_candidates` (`available_qty_nonneg` via `get_channel_sync_available_qty`). Not raw `product_variants.stock`. |
| Raise | New modes only. Target is sellable qty, one variant, `limit: 1`. Never above sellable. Old confirm still refuses a raise. |
| Undo | Same as plan 04: live qty must still equal `after_qty`, then `processEbayQuantityPatches` with `targetQty` = `before_qty`. The sync function cannot undo, because it would push sellable again. |
| Bundles | Virtual available qty comes from `get_channel_sync_available_qty` / `list_live_virtual_bundle_parents_for_component`. Refuse when `is_bundle_live_deduction_enabled` is false, same as the lower path. |
| Ended | Status in `ended`, `out_of_stock`, `withdrawn`, `inactive` (`ENDED_STATUSES` in `inventoryEbaySyncUtils.ts`) is a relist proposal, not a raise. |
| Do-not-list | Fail closed unless `ebay_do_not_list === false`. That refuses raise and relist. The sync helper does not check this flag. This plan must. |
| Backorder | If `products.site_only_backorder` exists (plan 17), true refuses raise and relist. If the column is absent, do not invent it; record that and still refuse nothing extra. |
| Flags | Seed `ebay_qty_raise` false and `ebay_relist` false. Missing settings or `acts_enabled` false: refuse. Fail closed. |
| Cap | Daily act count from `brain_settings` `daily_caps`, not `DAILY_CAP`. One listing per confirm. |
| Mismatch | Bell theme `parcel_not_received` when an approved import has `inventory_received_at` null for 2 days. No carrier call. |
| Phone | Theme `qty_raise` (not `stock_sync`) opens a page with before, after, Confirm, and Undo. Large buttons. |
| Decision log | Every preview, confirm, undo, and relist proposal writes `lever` `ebay_qty_raise` or `ebay_relist`. |
| Live patch | Confirm and undo refuse when `EBAY_ENABLE_LIVE_QUANTITY_PATCH` is not the string `true`, same as plan 04. Do not print the value. |
| Usage | Light. A quantity patch is not a generator. |
| Function cap | No new function. |

## Constraints

- `receive_parcel_import_inventory` sets `inventory_received_at`. Parcel `status` values are draft, needs_review, ready_to_approve, approved, voided, error. There is no `received` status and no tracking column (migration `20260818_create_parcel_imports.sql`).
- Theme `stock_sync` already gets a lower Confirm in `js/shared/adminNav.js`. A raise must use a different theme or the bell will offer the wrong act.
- Admin JS goes live on push. Only phase 12 pushes the raise page and the bell link.
- Do not edit `sync-ebay-inventory-quantity` or `inventoryEbaySyncUtils.ts`. Call them.
- Evidence records qty before and after and act ids. No tokens.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Leave `ebay_qty_raise` on after the one-listing undo? | No. Turn it off. Justin enables the next one. |
| Raise the full gap to sellable in one confirm? | Yes. One listing per confirm. Daily cap counts acts, not units. Never above sellable. |
| Confirm a relist from this plan? | No. Propose only. `ebay_relist` stays false. Smoke does not call the relist functions. |
| When is an approved parcel "not received"? | 2 days after `approved_at` with `inventory_received_at` null. Carrier door time is plan 31. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` (phase 6, solo), `js/shared/adminNav.js` (phase 8, solo), and `supabase/functions/brain-ebay-pulse/index.ts` (phase 9, solo). Does not edit `brainPulseSensors.ts`, `sync-ebay-inventory-quantity`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2 and 3 (both D, different SQL files); phases 4 and 5 (both F, different modules)
NOT:  solo beside anything; this plan beside another editor of brain-safe-act, brain-ebay-pulse, or adminNav.js
```

Up to 3 chats. Not beside plan 13 if that plan is still editing `brain-ebay-pulse` (this plan's phase 9 edits the pulse index, not the sensor file).

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/30-restock-raise-acts-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270217`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Fail closed unless `ebay_do_not_list === false`. Ended listings become `relist_proposal` with no relist call. Target qty equals sellable and never exceeds it.
- Sum sellable by `product_id` on `v_inventory_channel_sync_candidates`. Do not sum a code column.
- Themes `qty_raise` and `parcel_not_received` go on `PulseItem["theme"]` and `THEME_LEVERS`. The nav link is an `adminNav.js` edit, solo against plan 10.
- Both act flags end the smoke false. Qty raise does not invent an experiment day count; `windowFor` has no qty token. Reserved migration prefix `20270217`.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/restock-raise-acts`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Filled by phase 1. Empty until then.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#30-restock-raise-acts`](../INSPIRATION.md#30-restock-raise-acts). Sources: [`../inspiration/`](../inspiration/).
