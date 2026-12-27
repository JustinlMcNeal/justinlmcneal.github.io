# Brain restock parcel: ops runbook

Plan: [`docs/plans/brain/13-restock-parcel`](../plans/brain/13-restock-parcel/README.md) · scores: [`brain-sku-score.md`](brain-sku-score.md) · revive: [`brain-revive-workflow.md`](brain-revive-workflow.md) · decisions: [`brain-decision-log.md`](brain-decision-log.md) · profit source: [`PROFIT-SOT.md`](../plans/brain/01-foundation/PROFIT-SOT.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md)

Brain turns 30-day sell-through (90-day backup) into **one** proposed parcel order list on the admin bell, using the same shipping math as Parcel Planner. It sizes the parcel against a hard weight cap and a soft cash cap, keeps a small trial reserve, and skips SKUs that Revive says to stop restocking.

> **Justin orders by hand. Brain never does.** Brain never places a Baestao / 1688 / Alibaba order, never checks out, never contacts a supplier, and never writes eBay qty. The bell item and the planner panel are read-only proposals. Justin adds the lines he wants to the Parcel Planner plan and places the supplier order himself, outside Brain.

## Moving parts

| Piece | Path | Role |
|---|---|---|
| SQL | `supabase/migrations/20261225_brain_restock_cover.sql` | `brain_restock_cover(p_cover_days int default 45)` (product-level cover rows) and `brain_restock_cash_cap()` (one row: `profit_30d_cents`, `soft_cap_usd`). Seeds theme `restock` into `brain_push_prefs` when that table exists. Anon/public revoked; authenticated + service_role execute. Applied only in gated phase 10 via `brain-exec-sql.mjs` (never `supabase db push`). The old `parcel_planner_restock_suggestions` helper is unchanged. |
| Pure core | `supabase/functions/_shared/parcelProposalCore.ts` | Caps, shipping math, label tiers, holiday window, trial reserve, fill order. Zero I/O; Node 24 runs it directly. |
| Loader | `supabase/functions/_shared/parcelProposal.ts` | `buildRestockParcelProposal(supabase, opts)` → `{ item, meta }`. **Compute-only**: selects and read-only RPCs, `meta.writes = 0`. Never calls `insertDecision`, never upserts notifications. |
| Calibrate mode | `brain-ebay-pulse` `{"mode":"restock"}` | Runs the loader after auth and returns JSON **before** `runAllSensors`. Writes nothing (`written: 0`), with or without `dry_run`. |
| Daily sensor | `sensorRestockParcel` in `_shared/brainPulseSensors.ts` | Same loader inside `runAllSensors`, so the daily **`mode:"store"`** run emits 0–1 `restock` items. A loader error becomes an `info` item `restock-parcel-gap`. |
| Decision | Store path `buildProposalRow` + `THEME_LEVERS.restock = "restock_parcel"` (`brainLogCore.ts`) | Store is the **only** writer: it upserts the bell row and one `proposed` decision (dedupe `<ET-date>:restock-parcel`, light class). A second store run on the same ET date does not duplicate. |
| Bell link | `js/shared/adminNav.js` `BELL_THEME_PAGES.restock` | Act opens `/pages/admin/parcelImports.html#parcelPlanner`. No Confirm button (Confirm stays `stock_sync` only). |
| Planner panel | `js/admin/parcelImports/ui/parcelPlanner.js` | Read-only panel for the latest `restock` bell row. The old 90-day suggestion list stays as it was. No Order / checkout button. |
| Tests / checks / rollback | `scripts/brain/brain-restock-selftest.mjs`, `scripts/supabase/brain-restock-selftest.sql`, `brain-restock-check.sql`, `brain-restock-rollback.sql` | See [How to run things](#how-to-run-things). |

No new Edge Function and no new cron. The existing daily pulse `store` run is enough. Usage class: **light**.

## Which SKUs are candidates

`brain_restock_cover` works per **product** (same grain as the old planner helper):

| Rule | Value |
|---|---|
| Rate | `per_day = units_30d / 30`; if 30d units = 0, `units_90d / 90`. Cancelled-before-ship sales don't count. |
| Sellable | Sum of `get_channel_sync_available_qty` over the product's variants (admin sellable qty, never raw `product_variants.stock`). Live virtual-bundle parents are skipped; their components are ordered instead. |
| Cover | `days_of_cover = sellable / per_day`. Candidate when `per_day > 0` and cover < **45 days** (0 sellable with a rate counts). |
| Suggested qty | `max(0, ceil(per_day × 45 × 1.5) − sellable)`: 45 days of cover with the same **1.5×** buffer as the old helper. |
| Do-not-list | `products.ebay_do_not_list = true` never appears. Add site-only items (coins, TJ bag, etc.) by hand in Parcel Planner if the site needs them. |
| Stop restocking | When Plan 08's `v_brain_revive_board` exists, SKUs with `next_action = 'propose_end'` **or** `package->>'stop_restocking' = 'true'` are excluded (matched on product code). If the view is missing, the filter is skipped (fail-open) and `meta.notes` says so. |
| Scores | `brain_sku_scores` `platform = 'overall'`: `state = 'excluded'` is skipped; a higher score wins ties on profit per gram. Missing scores → profit per gram only. |
| Line fail-safes | Skip lines with `unit_weight_g <= 0` or a missing/non-positive `last_unit_price_cny` (Brain never invents landed cost). Weight comes from the last parcel mapping, else `products.weight_g`. |

## Caps and fill

| Cap | Rule |
|---|---|
| Hard weight | **8,500 g**, checked on both **physical** and **charged** grams (`charged = raw × volumeFactor`). Over cap → the weakest profit-per-charged-gram lines drop until it fits. A single unit over 8,500 g alone is excluded with a reason. |
| Soft cash | `min($500, 50% × trailing-30-day Orders profit)`. Profit is `v_order_summary_plus.profit_cents` filtered by `order_date` in the last 30 days (the Orders page number, not a second profit). Cash = items + full shipping in USD. |
| Trial reserve | ~**$50** of the soft cap (at most half of it) held as **2–4 empty trial slots**, no product ids. Plan 19 fills them. |
| Holiday share | When a holiday (Christmas, Valentine's, July 4th) is 0–35 days away (~5 weeks), ~**25%** of value is themed. Nov–Feb can fill it with beanie codes KK-0001, KK-0016, KK-0017, KK-0022, KK-0035; otherwise the themed slots stay empty for Justin to fill. |
| Fill order | Best expected profit per charged gram while unit profit stays **> 0**. It doesn't stop at the cheapest tiny box. |

Shipping math mirrors `parcelPlanMath.js`: `shipCny = fixedCny + perKgCny × max(chargedKg, 0.5)`. Fallbacks ¥300 fixed + ¥55/kg, volume 1.25×, FX 7.21. The loader may use a fit from the 20 newest non-voided `parcel_imports` and falls back to those constants when the fit is missing. Expected unit profit uses the Phase 1 label tiers (`profitPreview.js`) + FVF 13.25% + $0.40 fixed + 8% ad.

Caps live in `parcelProposalCore.ts` constants. Changing them is a plan change (update the plan README + self-test), not an ops tweak.

## Quiet vs warn vs action

| Outcome | When | What you see |
|---|---|---|
| **Quiet** | Zero cover candidates after stop-restocking / score filters (healthy cover). | Nothing. No bell row, no decision. Planner panel: "No Brain restock proposal yet…". |
| **Warn `soft_cap_zero`** | Trailing-30d Orders profit is missing or ≤ 0, so the soft cap is $0. | One `warn` bell row, `lines: []`, `payload.reason = "soft_cap_zero"`. No order is implied. |
| **Warn `empty_after_filters`** | Candidates existed, but every line failed weight / ¥ price / hard-cap filters. | One `warn` bell row, `lines: []`, `payload.reason = "empty_after_filters"`. Fix weights / last ¥ prices in Parcel Planner mappings. |
| **Action** | At least one fillable line within both caps. | One `action` bell row `restock-parcel`, `theme: "restock"`, `proposeOnly: true`, plus one `proposed` decision with lever `restock_parcel`. |
| Sensor error | Loader / RPC failed. | `info` item `restock-parcel-gap` in the pulse output. Check the migration functions and re-run `mode:"restock"`. |

**Push:** Plan 11 pushes `severity = 'action'` only (one digest per store run, themes enabled in `brain_push_prefs`). Restock **warns never push**; they stay on the bell and Today. A filled action proposal can be part of the morning digest when `restock` is enabled in prefs.

## Reading the bell item and planner panel

Bell row payload (merged as base keys → `item.payload` → Plan 06 score meta, so lines and score keys both survive):

| Key | Meaning |
|---|---|
| `lines[]` | `{ product_id, code, name, qty, unit_weight_g, unit_price_cny, sell_price_usd, landed_usd, expected_profit_usd, line_profit_usd, themed, score_overall }`. Landed and expected profit are per unit; `line_profit_usd` = per unit × qty. |
| `physical_g` / `charged_g` | Parcel grams, both ≤ 8,500. |
| `cash_usd` | Items + shipping, USD (≤ soft cap). |
| `soft_cap_usd` | The cap used tonight. |
| `trial_slots[]` / `themed_slots[]` | Empty slots `{ kind, budget_usd, holiday? }`. |
| `url` | `/pages/admin/parcelImports.html#parcelPlanner` |
| `reason` | Warn only: `soft_cap_zero` / `empty_after_filters`. |

Act on the bell opens Parcel Planner. The **Brain restock** panel there shows the latest `restock` row: lines, qty, landed, expected profit, weight, cash, trial/themed slots, and any refusal reason. Copy the lines you want into the plan above it, then order on Baestao yourself. Skipping a proposal is fine; it's a suggestion.

## How to run things

Run from the repo root on Justin's PC. Never `supabase db push`; never `supabase functions download` in the repo root.

| Task | Command |
|---|---|
| Core self-test (Node 24, no Deno) | `node scripts/brain/brain-restock-selftest.mjs` → exit 0 (over-cap refusal, soft-cap-zero empty, missing-weight skip, trial reserve, fill order, single-unit overweight). |
| SQL self-test (transactional, persists nothing) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-selftest.sql --expect-error brain_restock_selftest_passed` |
| Drift check (SELECT only) | `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-check.sql`: candidate count, soft cap, do-not-list leakage (must be 0), virtual-parent leakage (must be 0). |
| Calibrate (compute-only, writes 0) | `node scripts/supabase/invoke-brain-pulse.mjs --mode restock`: returns `item` + `meta` (candidates, soft cap, stop-restocking exclusions, projected weight/cash), `written: 0`. |
| Daily path | The existing pulse `mode:"store"` cron. `sensorRestockParcel` emits the item; store writes the bell row + decision. Manual: `node scripts/supabase/invoke-brain-pulse.mjs --mode store` (add `--dry-run` to preview). |
| Deploy (gated phase 11 only) | `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` |

`mode:"restock"` is for calibration and dry JSON only. It is **not** proof the bell works; the live proof is a `mode:"store"` run (phase 12 `EVIDENCE.md`).

## Rollback

1. Stop the bell item without touching SQL: revert `sensorRestockParcel` from `runAllSensors` and redeploy `brain-ebay-pulse` (store then writes no restock rows).
2. Drop the functions: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-restock-rollback.sql` drops `brain_restock_cover` and `brain_restock_cash_cap`. The `restock` row seeded in `brain_push_prefs` may remain; it's harmless (or set `enabled = false` to mute pushes).
3. Existing bell rows / decisions stay as history. Cancel open `proposed` restock decisions through the normal decision-log flow if needed.
4. The old `parcel_planner_restock_suggestions` list in Parcel Planner is unaffected throughout.

## Plan 73: crew draft inside Plan Next Parcel

Added 2026-12-27. The separate Brain restock panel is removed. The `restock` bell stays and still opens Plan Next Parcel.

- Crew rows are `parcel_plan_items` with `source = 'brain'`. Justin's rows are `source = 'manual'`.
- The crew changes only its own `status = 'planned'` rows where `owner_edited = false`. Editing qty, price, weight, or variant on a crew row sets `owner_edited`. Removing a crew row sets `removed` and `dismissed_until` to now plus `dismiss_snooze_days` (14), unless cover falls below half the target.
- Price ladder: last matched import line, then the newest `brain_product_quotes` row within `quote_max_age_days` (180), then Needs data. `products.unit_cost` is never converted to �.
- Weight ladder: last import line, then `products.weight_g`, then Needs data.
- Cover uses `brain_restock_cover_v2`: sellable plus units on the way. v1 is unchanged.
- Needs data sits above the plan table, with a � quote box and Refresh draft.
- `brain_parcel_draft_config.auto_draft_enabled` was turned on 2026-12-27. To turn the crew draft off: `update brain_parcel_draft_config set auto_draft_enabled = false where id = 1;`
- Every crew write also checks `brain_settings.acts_enabled`.
- 1688 stays off. Brain never orders, pays, or changes stock.

Incoming parcels: [`parcel-incoming.md`](parcel-incoming.md).
