# KK Brain — restock raise acts

**Goal:** After admin stock rises, propose raising eBay quantity (and virtual-bundle quantity) one listing at a time, with before/after, undo, a cap, and a kill switch. Ended listings get a relist-or-leave proposal. Do-not-list and site-only backorder never move up.

**Done when:** A view lists raise candidates; `brain-safe-act` can preview, confirm, and undo act type `ebay_qty_raise` (undo row `ebay_qty_raise_undo`) and the old lower confirm still returns `raise_not_allowed` when the target is above cache; `ebay_qty_raise` and `ebay_relist` are false in `brain_settings` after the smoke; one Justin-picked listing was raised and undone on live eBay; a do-not-list preview and an ended-listing preview did not call `relist-ebay-from-product`; `EVIDENCE.md` has the act ids.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 12, 13, 14

**Auto-run-gated:** off

Phase 12 applies SQL, deploys, and pushes admin files to main. Phase 13 raises live eBay qty. Standing go does not cover those writes, so Auto-run-gated stays off.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`PHONE.md`](PHONE.md) · [`EVIDENCE.md`](EVIDENCE.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../04-safe-acts/`](../04-safe-acts/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../13-restock-parcel/`](../13-restock-parcel/) · [`../17-site-pod/`](../17-site-pod/) · [`../27-policy-guard/`](../27-policy-guard/) · [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

Plan 04 only lowers. In `brain-safe-act`, `afterQty > cache` returns `raise_not_allowed (restock sync is propose-only)`, and confirm treats live qty already at or below the target as a no-op. The push itself is `sync-ebay-inventory-quantity` (`mode` `update_qty` or `variation_child_update_qty`), which sets the listing to sellable qty and is not lower-only. Undo already uses `processEbayQuantityPatches` with an explicit `targetQty`. This plan adds the raise side on new modes. The old lower confirm stays lower-only. The bell today summarizes raises as `stock-raise-summary` and does not confirm them.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Phase 1 stopped if settings were missing, and phase 9 wrote a decision only when `brainLog` happened to exist. | Hard-stop unless **04 + 09 + 13** are `Done`, `brain_settings` exists, the lower confirm still has `raise_not_allowed`, and `_shared/brainLog.ts` exists. |
| `THEME_LEVERS` was locked on `brainPulseUtils.ts`. | Wire `qty_raise` and `parcel_not_received` on `PulseItem` **and** `brainLogCore` `THEME_LEVERS`. |
| Shared files omitted utils and log core. Execution locks listed `brainPulseSensors.ts` and `amazonAuthUtils.ts`. | Solo locks are `brain-safe-act`, pulse, `brainPulseUtils.ts`, `brainLogCore.ts`, and `adminNav.js`. |
| Gated prompts said "Auto runs…" and pasted Pulse and Cron CLI these phases do not all use. Close used `-Chain`. | Owner-go CLI per phase. Close Done without `-Chain`. |
| A raise could be read as a change to plan 04, and a missing `site_only_backorder` read could look clear. | Old confirm still returns `raise_not_allowed` on a raise. New modes only. When the column exists, `true` refuses raise and relist; a failed read refuses. When it is absent, do not invent it. |
| "Skip do-not-list" and empty-on-error looked like clearance. | Refuse unless `ebay_do_not_list === false`. Lookup error refuses. Never auto-end. |
| A qty experiment could invent a day count. | No experiment row. `windowFor` has no qty token. Do not hardcode days. |
| Smojo slug was `complete plan brain/restock-raise-acts`. | `"complete plan 30-restock-raise-acts"`. |

## Audit 2026-12-10

Checked against the repo, plans 14, 25, 38, and 39, and the DO-NOT-LIST, ORG, USAGE, and CHANNELS locks.

| Change | Why |
|---|---|
| Backorder guard is real now | Plan 17 is Done and `siteBackorderGuard.ts` plus the column exist. Dropped the when-the-column-exists branches; raise and relist call the guard. |
| Depends adds 17 and 27 | 17 owns the guard; 27 owns `checkBrainPolicy`. Order is 27, 29, 30 (shared solo files; Parallel check 2026-12-10). |
| Away mode | Decided: raise and undo are not away-gated (light qty acts, one tap each). |
| Profit | View adds `sold_30d`; scan ranks by sell-through, max 5 bells per day. |
| Plan 39 | Preflight required for `ebay_qty_raise` once 39 is Done. |
| Checked, unchanged | Prefixes `20270217` and `20270217b` free; 04, 09, 13 Done; no new function; live raise stays gated (phase 13). |

## Audit 2026-12-13 (one-shot)

Repo check against live `brain-safe-act`, sync candidates view, plan 29 image patterns, and plan 48. Goal: a fresh session can ship without inventing act types, columns, or seatbelts.

| Gap | Fix |
|---|---|
| Phase 2 said filter `rule_type = 'virtual_bundle'` on `v_inventory_channel_sync_candidates` | That view has **no** `rule_type` column. Virtual sellable already comes from `get_channel_sync_available_qty` / `available_qty_nonneg`. Include those rows as ordinary candidates; refuse when a `virtual_bundle` rule exists and live deduction is off (same as plan 04). |
| `sold_30d` left unnamed until phase 1 | Lock source: `v_ebay_listing_workspace.sold_qty_30d` (alias `sold_30d`). Same join plan 29's `image_gap_scan` uses. Phase 1 only verifies it. |
| Undo act type / family unspecified | Confirm logs `ebay_qty_raise`. Undo logs `ebay_qty_raise_undo` and maps to family `ebay_qty_raise` in `ACT_FAMILY_OF` (do **not** reuse `ebay_qty_undo`, which gates on `ebay_qty_lower`). Add that map in `brainGovernorCore.ts`. |
| Policy only on preview | Match plans 27/29: `checkBrainPolicy` on `raise_preview`, `raise_confirm`, and `relist_preview`. Raise is **not** in `POLICY_EXEMPT_ACT_TYPES`. |
| "Sync helper does not check do-not-list" | Sync **does** filter `true` flags but **fail-opens** on lookup error. This plan still requires `ebay_do_not_list === false` itself. |
| `ENDED_STATUSES` is private in `inventoryEbaySyncUtils.ts` | Copy the four statuses into `brainQtyRaise.ts`. Self-test asserts the set matches the sync-utils source string. Do not edit that file. |
| Confirm could trust the bell payload | Recompute sellable and route at confirm (plan 04 rule). Never trust stored before/after. |
| Hardcoded scan/gap knobs with no home | Named constants in pure modules: `QTY_RAISE_SCAN_DAILY_BELL_CAP = 5`, `PARCEL_RECEIVE_GAP_DAYS = 2`. Act writes stay on `daily_caps.ebay_qty_raise` (adjust via `settings_update`). |
| Plan 48 sale sync can auto-push sellable | Not this plan's write path. Confirm no-ops when live already equals sellable; undo refuses when live ≠ `after_qty`. |
| Solo locks omitted governor core | Phase 6 also edits `brainGovernorCore.ts` for `ACT_FAMILY_OF`. |

## Not this plan

- Lower-only qty (plan 04). Do not weaken that path. Do not send a raise through the old confirm.
- Placing a supplier order (plan 13 proposes; this plan does not).
- Carrier tracking. No tracking column exists on `parcel_imports`. "Arrived" here means `status = approved` and `inventory_received_at` is null. Delivered-but-not-received waits for plan 31's view.
- Auto-relist. Ended listings are a proposal. `relist-ebay-from-product` and `relist-ebay-variation-group` stay unused while `ebay_relist` is false.
- Ending a listing, price, ads, or titles.
- A new edge function.
- Sale/cancel auto qty push (plan 48). That plan does not add `ebay_qty_raise` and does not edit `brain-safe-act`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **04**, **09**, **13**, **17**, and **27** Done. Phase 1 stops if `brain_settings`, `brainLog.ts`, `siteBackorderGuard.ts`, `brainPolicy.ts`, or the lower-only `raise_not_allowed` branch is missing. Never runs beside 27 or 29 (shared solo files). |
| Stock | Admin sellable qty from `v_inventory_channel_sync_candidates` by **`product_id`** / **`variant_id`** (`available_qty_nonneg` via `get_channel_sync_available_qty`). The view has no `code` column and no `rule_type` column. Not raw `product_variants.stock`. |
| Raise | New modes only (`raise_preview`, `raise_confirm`, `raise_undo`, `relist_preview`). Act type `ebay_qty_raise`. Target is sellable qty, one variant, `limit: 1`. Never above sellable. Recompute at confirm. The old lower confirm still returns `raise_not_allowed` when `afterQty > cache`. |
| Undo | Act type `ebay_qty_raise_undo`, family `ebay_qty_raise` via `ACT_FAMILY_OF`. Live qty must still equal `after_qty`, then `processEbayQuantityPatches` with `targetQty` = `before_qty`. The sync function cannot undo (it would push sellable again). Smoke undoes **before** turning `ebay_qty_raise` off. |
| Route | Single-SKU → `update_qty` with one `variantIds` entry and `limit: 1`. Variation child → `variation_child_update_qty` with explicit `quantity` = sellable when phase 1 / candidate state allows. Never `productIds` (siblings). |
| Bundles | Virtual available qty already sits on the candidates view via `get_channel_sync_available_qty`. Do not filter a missing `rule_type` column. Refuse when a `virtual_bundle` rule exists and `is_bundle_live_deduction_enabled` is false, same as the lower path. |
| Ended | Status in `ended`, `out_of_stock`, `withdrawn`, `inactive` (copy of `ENDED_STATUSES`) is a relist proposal, not a raise. |
| Do-not-list | Fail closed unless `ebay_do_not_list === false`. That refuses raise and relist. Sync's fail-open helper is not clearance. Never auto-end. |
| Backorder | Call `checkSiteBackorderGuard` with action `qty_set` or `relist`, and pass `currentQty` + `targetQty` on raise. `flagged` and `unreadable` refuse (fail closed). Plan 04 may still lower toward 0. |
| Flags | Seed `ebay_qty_raise` false and `ebay_relist` false. Missing settings or `acts_enabled` not true: refuse. Fail closed. |
| Cap | Daily **act** count from `brain_settings` `daily_caps.ebay_qty_raise` (seed equal to `ebay_qty_lower`, adjust later via `settings_update`). One listing per confirm. Undo counts against the same family. |
| Scan / gap knobs | `QTY_RAISE_SCAN_DAILY_BELL_CAP = 5` and `PARCEL_RECEIVE_GAP_DAYS = 2` live as named exports in the pure modules (single home; change + redeploy to adjust). Do not invent a second settings column in this plan. |
| Experiment | None. `windowFor` has no qty token. Do not invent a day count. `THEME_LEVERS.qty_raise = "qty"` stamps the decision only. |
| Mismatch | Bell theme `parcel_not_received` when an approved import has `inventory_received_at` null for `PARCEL_RECEIVE_GAP_DAYS` after `approved_at`. No carrier call. `THEME_LEVERS.parcel_not_received = "restock_parcel"`. |
| Phone | Theme `qty_raise` (not `stock_sync`) opens a page with before, after, Confirm, and Undo. Large buttons. `stock_sync` stays the plan 04 lower Confirm. |
| Decision log | Every preview, confirm, undo, and relist proposal writes a decision. A failed log write does not patch. |
| Live patch | Confirm and undo refuse when `EBAY_ENABLE_LIVE_QUANTITY_PATCH` is not the string `true`, same as plan 04. Do not print the value. |
| Usage | Light. A quantity patch is not a generator. |
| Function cap | No new function. |
| Policy | `raise_preview`, `raise_confirm`, and `relist_preview` call `checkBrainPolicy`. A block refuses that SKU. Raise is not policy-exempt. |
| Away mode | No away gate: raise and undo are light qty acts like `ebay_qty_lower`, and each is Justin's one tap. Relist stays a proposal. |
| Priority | View column `sold_30d` = `v_ebay_listing_workspace.sold_qty_30d`. `qty_raise_scan` ranks by it, inserts at most `QTY_RAISE_SCAN_DAILY_BELL_CAP` bells per day, runs `checkBrainPolicy` per candidate (skip on block), and ranks relist proposals by past sell-through. Profit means `v_order_summary_plus.profit_cents` (plan 25). |
| Plan 39 | When plan 39 is Done, turning `ebay_qty_raise` on also needs its preflight. Until then the one-listing smoke is the proof. |
| Confirm no-op | If recomputed sellable ≤ live (or cache) qty, refuse `already_matched` / no-op — do not write. Covers a plan 48 sale sync that already pushed sellable. |

## Refusal codes (phase 6 locks the same set in code)

| Code | When |
|---|---|
| `raise_not_allowed` | Old lower confirm sees `afterQty > cache` (must stay). |
| `already_matched` | Raise confirm: sellable already ≤ live/cache. |
| `act_type_disabled` / `kill_switch_off` / `daily_cap_unconfigured` / `daily_cap_reached` / `settings_unavailable` | Seatbelt gate on family `ebay_qty_raise`. |
| `do_not_list` / `do_not_list_unknown` / `do_not_list_lookup_failed` | Flag not exactly `false`, or lookup error. |
| `policy_blocked` | `checkBrainPolicy` block. |
| `site_backorder_refused` | Guard `flagged` or `unreadable` (map guard `reason` into the payload detail). |
| `live_deduction_off` | Virtual bundle rule present and live deduction off. |
| `sellable_unknown` | `available_qty` / RPC unreadable. |
| `ended_relist_proposal` | Status in ended set → `relist_preview` only, never raise patch. |
| `live_patch_disabled` | Env flag not the string `true`. |
| `live_qty_changed` / `live_qty_unreadable` | Undo / confirm live read. |
| `decision_log_failed` | Failed decision write → no patch. |

Gate codes come from `checkActGate` (`GATE_CODES` in `brainGovernorCore.ts`); every one is in the table above.

### Raise request refusals (phase 6, `RAISE_REQUEST_REFUSAL_CODES` in `brain-safe-act`)

Request and plumbing refusals of the raise modes. Every raise-mode refusal goes through `refuseRaise` with a code from the table above or this one; the phase 6 self-test locks both tables to the code.

| Code | When |
|---|---|
| `invalid_product_id` | `product_id` is not a uuid (preview modes, or the bell payload on confirm). |
| `invalid_variant_id` | `variant_id` is not a uuid. |
| `invalid_notification_id` | `raise_confirm` without a bell uuid. |
| `invalid_act_log_id` | `raise_undo` without an act log uuid. |
| `product_not_found` | Product row missing. |
| `variant_not_found` | No `v_inventory_channel_sync_candidates` row for that product + variant. |
| `notification_not_found` | Bell missing or unreadable. |
| `not_qty_raise` | Bell theme is not `qty_raise`. |
| `notification_dismissed` | Bell was dismissed. |
| `listing_not_active` | Listing status is neither `active` nor in the ended set. |
| `not_ended` | `relist_preview` on a listing that is not ended. |
| `not_eligible` | Not a one-variant push (variation state, multi-variant without group, missing offer id) or undo target unresolved. |
| `bell_write_failed` | Bell upsert / read-back / link failed after the decision write. |
| `ebay_not_connected` | No eBay token; nothing written. |
| `sync_failed` | `raise_confirm` called the sync but the raise did not apply (row logged `failed`). |
| `act_not_found` | Act row missing or unreadable (or the earlier-undo lookup failed). |
| `not_undoable` | Not an applied `ebay_qty_raise` row, an undo row, or no usable before/after. |
| `already_undone` | Row already undone, or an applied undo exists. |
| `undo_window_expired` | Raise is 7 days old or more. |
| `undo_failed` | `processEbayQuantityPatches` did not restore `before_qty` (row logged `failed`). |

## Constraints

- `receive_parcel_import_inventory` sets `inventory_received_at`. Parcel `status` values are draft, needs_review, ready_to_approve, approved, voided, error. There is no `received` status and no tracking column (migration `20260818_create_parcel_imports.sql`).
- Theme `stock_sync` already gets a lower Confirm in `js/shared/adminNav.js`. A raise uses `qty_raise` so that Confirm stays lower-only.
- Theme wiring: add `qty_raise` and `parcel_not_received` to `PulseItem["theme"]` **and** `THEME_LEVERS` in `brainLogCore.ts` (`qty_raise` → `qty`, `parcel_not_received` → `restock_parcel`). Phase 8 adds `BELL_THEME_PAGES.qty_raise` only. `parcel_not_received` has no Confirm button in this plan, so it cannot raise qty.
- Admin JS goes live on push. Only phase 12 pushes the raise page, its script, and the `qty_raise` bell link.
- Do not edit `sync-ebay-inventory-quantity` or `inventoryEbaySyncUtils.ts`. Call them. Copy `ENDED_STATUSES`; self-test locks the copy.
- Evidence records qty before and after and act ids. No tokens.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Leave `ebay_qty_raise` on after the one-listing undo? | No. Turn it off **after** undo succeeds. Justin enables the next one. |
| Raise the full gap to sellable in one confirm? | Yes. One listing per confirm. Daily cap counts acts, not units. Never above sellable. |
| Confirm a relist from this plan? | No. Propose only. `ebay_relist` stays false. Smoke does not call the relist functions. |
| When is an approved parcel "not received"? | `PARCEL_RECEIVE_GAP_DAYS` (2) after `approved_at` with `inventory_received_at` null. Carrier door time is plan 31. |
| How many raise bells per day? | `QTY_RAISE_SCAN_DAILY_BELL_CAP` (5). Change the constant and redeploy to adjust. |
| Daily act write cap? | Seed equal to `ebay_qty_lower` (10 today). Adjust later with `settings_update` on `daily_caps.ebay_qty_raise`. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phase 6), `brainPulseUtils.ts` and `brainLogCore.ts` (same phase — theme union and `THEME_LEVERS` only), `brainGovernorCore.ts` (same phase — `ACT_FAMILY_OF` only: `ebay_qty_raise_undo` → `ebay_qty_raise`), `js/shared/adminNav.js` (phase 8 — `BELL_THEME_PAGES.qty_raise` only), and `supabase/functions/brain-ebay-pulse/index.ts` (phase 9, mode `qty_raise_scan` before `runAllSensors`). Calls `sync-ebay-inventory-quantity` and does not edit it. Does not edit `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-listing`, `ebay-manage-ads`, or `pages/admin/brain.html`. Do not run beside another Active editor of those solo files (plans 14–17 and 29 share several of them).

## Parallel chats

```text
OK:   phases 2 and 3 (both D, different SQL files); phases 4 and 5 (both F, different modules)
NOT:  solo beside anything; this plan beside another editor of brain-safe-act, brain-ebay-pulse, brainPulseUtils.ts, brainLogCore.ts, brainGovernorCore.ts, or adminNav.js
```

Up to 3 chats. Not beside plan 13 if that plan is still editing `brain-ebay-pulse`.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated:** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/30-restock-raise-acts-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- Themes `qty_raise` and `parcel_not_received`: add to `PulseItem["theme"]` and `THEME_LEVERS` in `brainLogCore.ts` (`qty` and `restock_parcel`). Phase 8 adds `BELL_THEME_PAGES.qty_raise` only. Leave `stock_sync` on the lower Confirm. `parcel_not_received` gets no Confirm button here.
- Mode `qty_raise_scan` branches before `runAllSensors`. Keep modes `preview`, `send`, and `store`.
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance.
- The old lower confirm still returns `raise_not_allowed` when the target is above live qty. Raise confirm is a different mode. It calls `checkSiteBackorderGuard` (`qty_set`, with current and target qty) and refuses when the guard refuses or cannot read the flag.
- Ended listings become `relist_proposal` with no relist call. Target qty equals sellable and never exceeds it. Sum sellable by `product_id` only when the candidates view already exposes that grain — never invent a `code` sum.
- No `brain_experiments` row for qty. `windowFor` has no qty token. Do not invent days.
- Solo locks for this plan: `brain-safe-act`, `brain-ebay-pulse`, `brainPulseUtils.ts`, `brainLogCore.ts`, `brainGovernorCore.ts`, `js/shared/adminNav.js`. Do **not** edit `brainPulseSensors.ts`, `amazonAuthUtils.ts`, or the sync function.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270217`. Files: `20270217_v_brain_qty_raise_candidates.sql`, `20270217b_ebay_qty_raise_flags.sql`. Checked 2026-12-13: no `supabase/migrations/20270217*` file. Plan 29 owns `20270216`. Plan 31 owns `20270218`. Do not take either.
- Both act flags end the smoke false. `ebay_relist` stays false for the whole plan.
- Pure modules export `QTY_RAISE_SCAN_DAILY_BELL_CAP`, `PARCEL_RECEIVE_GAP_DAYS`, `RAISE_ACT_TYPE` (`ebay_qty_raise`), `RAISE_UNDO_ACT_TYPE` (`ebay_qty_raise_undo`), and the refusal-code map.

## How to execute

1. Wait until plans **04**, **09**, **13**, **17**, and **27** are `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 30-restock-raise-acts"`. Smojo verifies those deps are `Done` and no conflicting solo-file plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/restock-raise-acts phase N` (one phase per chat; parallel prep chats update `PHASES.md` via `mark-phase.ps1`).
4. **Auto-run-gated:** off. Smojo stops at gated phases 12–14 for Justin's go in that chat (standing go does not cover push to main or a live qty raise). After go, run the local CLI in the PROMPTS block — never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. Close marks Done **without** `-Chain`.

## Phase 1 findings

**Pre-verified 2026-12-13 (phase 1 confirms, does not reinvent):**

| Fact | Value |
|---|---|
| Lower modes | `preview` / `confirm` / `undo`; act `ebay_qty_lower`; undo `ebay_qty_undo` → family `ebay_qty_lower` |
| Raise modes (this plan) | `raise_preview` / `raise_confirm` / `raise_undo` / `relist_preview`; act `ebay_qty_raise`; undo `ebay_qty_raise_undo` → family `ebay_qty_raise` |
| Sync write modes | `update_qty`, `variation_child_update_qty` |
| Undo helper | `processEbayQuantityPatches` with explicit `targetQty` (not HTTP sync) |
| `raise_not_allowed` | Still on lower confirm when `afterQty > cache` / child qty |
| `ENDED_STATUSES` | `ended`, `out_of_stock`, `withdrawn`, `inactive` (private in sync utils — copy, do not export-edit) |
| Do-not-list helper | `loadEbayDoNotListProductIds` returns empty set on error (fail-open) — raise path must not use that as clearance |
| Backorder | `products.site_only_backorder` from `20270204`; `checkSiteBackorderGuard` |
| Policy | `checkBrainPolicy`; raise not exempt |
| Parcel | statuses draft…error; `approved_at`; `inventory_received_at`; no tracking column; no `received` status |
| `sold_30d` source | `v_ebay_listing_workspace.sold_qty_30d` |
| Virtual bundles on candidates view | Qty via `available_qty_nonneg`; **no** `rule_type` column on the view |
| Migration prefix | `20270217` free (29=`20270216`, 31=`20270218`) |
| Knobs | Act cap → `daily_caps.ebay_qty_raise`; scan bells → `QTY_RAISE_SCAN_DAILY_BELL_CAP=5`; gap → `PARCEL_RECEIVE_GAP_DAYS=2` |

Phase 1 still records the live `[functions.*]` count and any drift from the table above.

**Phase 1 confirmed 2026-12-13 (live repo + DB read):** deps 04/09/13/17/27 all Done; `brain_settings` singleton present (1 row, `acts_enabled` true, no `ebay_qty_raise` / `ebay_relist` keys yet); `brainLog.ts`, `siteBackorderGuard.ts` (actions `relist`/`qty_set`/`end`, states flagged/clear/unreadable), `brainPolicy.ts` exist; lower confirm still returns `raise_not_allowed` on `afterQty > cacheQty` and `afterQty > childQty` (brain-safe-act ~L779/L812); sync call routes `update_qty` (`variantIds`, `limit: 1`) / `variation_child_update_qty` (explicit `quantity`); undo via `processEbayQuantityPatches`; `ENDED_STATUSES` private at `inventoryEbaySyncUtils.ts` L24 = ended/out_of_stock/withdrawn/inactive; `loadEbayDoNotListProductIds` returns empty Set on error (fail-open); `POLICY_EXEMPT_ACT_TYPES` = ebay_qty_lower, ebay_qty_undo only; `ACT_FAMILY_OF` has only `ebay_qty_undo → ebay_qty_lower`; `parcel_imports` has `status`, `approved_at`, `inventory_received_at`, no tracking column; `products.site_only_backorder` + `ebay_do_not_list` present; `v_ebay_listing_workspace.sold_qty_30d` present; `v_inventory_channel_sync_candidates` has no `rule_type` and no `code` column (keys `product_id`/`variant_id`, qty `available_qty_nonneg`); no `supabase/migrations/20270217*` (latest 20270216b); `[functions.*]` in config.toml = **18**.

**Drift:** `daily_caps.ebay_qty_lower` is **10000** live, not 10. Phase 3 still copies the live lower cap as locked; Justin can tighten `daily_caps.ebay_qty_raise` later via `settings_update`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#30-restock-raise-acts`](../INSPIRATION.md#30-restock-raise-acts). Sources: [`../inspiration/`](../inspiration/).
