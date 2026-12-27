# KK Brain — restock and parcel proposal

**Goal:** Turn 30-day sell-through (90-day backup) into one parcel order-list proposal on the admin bell, using Parcel Planner shipping math, sellable qty, score/revive seatbelts, and never placing an order.

**Done when:** `brain_restock_cover` + `brain_restock_cash_cap` are live; `_shared/parcelProposalCore.ts` passes `node scripts/brain/brain-restock-selftest.mjs` and SQL self-test passes on live; a live **`mode:"store"`** run writes one `restock` bell item whose decision comes from store `buildProposalRow` (`lever = restock_parcel` via `THEME_LEVERS`) — either a filled action proposal (lines + landed + expected profit; physical **and** charged ≤ 8.5 kg; cash ≤ both soft caps; ~$50 trial reserve) **or** an explicit warn (`soft_cap_zero` / `empty_after_filters`) when that is the honest outcome; `stop_restocking` / `propose_end` SKUs are excluded when Plan 08's board exists; payload carries lines/reason; Act opens Parcel Planner (no Confirm/Order); no supplier or marketplace call was made. Every earlier PHASES row is Done.

**Status:** Done (2026-12-08)

**Auto-chain:** off

**Auto-run-gated:** on

**Gated phases:** 10, 11, 12

Gated phases apply SQL, deploy `brain-ebay-pulse`, calibrate `mode:"restock"`, and run one live `mode:"store"` smoke — zero marketplace writes, zero spend, zero customer email/push, zero push to `main`. Smojo runs them under owner standing go (2026-12-07) via local CLI. Phases 1–9 write docs, SQL, and code files only.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · runbook [`docs/ops/brain-restock-parcel.md`](../../../ops/brain-restock-parcel.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/FUTURE.md`](../01-foundation/FUTURE.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/PROFIT-SOT.md`](../01-foundation/PROFIT-SOT.md) · [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · scores [`../06-sku-score/`](../06-sku-score/) · revive [`../08-revive-workflow/`](../08-revive-workflow/) · push prefs [`../11-push-and-chat/`](../11-push-and-chat/)

## Why

Flat "qty under 10" treats a fast seller and a dead SKU the same. The shop already fits inbound freight in `js/admin/parcelImports/utils/parcelPlanMath.js`. This plan fills a parcel from velocity + that math, respects revive "stop restocking," and asks Justin. It does not check out.

## What the 2026-12-07 audit fixed

| Gap in the first draft | Fix in this version |
|---|---|
| Required `deno check` / `deno test` (Deno is not installed locally). | Pure erasable `_shared/parcelProposalCore.ts` + `node scripts/brain/brain-restock-selftest.mjs`; loader in `_shared/parcelProposal.ts`. |
| Sensor-only path with no dry-run mode, no SQL self-test/check/rollback, no Waves. | Wave table + `Parallel = A/B`; compute-only `mode:"restock"` + `sensorRestockParcel` on the daily store path; `brain-restock-{selftest,check,rollback}.sql`; gated apply → deploy + calibrate → live **`mode:"store"`** smoke. |
| Stale "brainLog / brain_sku_scores not in tree" and no Plan 08 seatbelt. | Depends on Plan **06** Done; Plan **05** logging required; **fail-open** on Plan 08 `v_brain_revive_board` (`stop_restocking` / `propose_end`) and Plan 11 `brain_push_prefs` seed for theme `restock`. |
| Payload never copied lines (`buildNotificationRows` only stamps source/item_id/propose_only/generated_at); no bell deep-link; no push-prefs seed. | Optional `payload` on `PulseItem` merged into notification rows; `BELL_THEME_PAGES.restock` → Parcel Planner; seed `restock` into prefs when the table exists. |
| Unbounded / wrong profit scan risk; cancelled sales counted; virtual parents orderable. | Cash cap uses `v_order_summary_plus.profit_cents` filtered by `order_date` last 30d; velocity excludes `cancelled_before_ship`; sellable via `get_channel_sync_available_qty`; live virtual parents skipped (order components). |
| Empty healthy-stock nights could still spam; soft-cap $0 looked like a filled proposal. | Healthy cover → **silence** (no row). Soft cap $0 / missing profit → one **warn** with reason, zero lines. |

## What the second sweep fixed

| Gap after the first rebuild | Fix |
|---|---|
| Loader called `insertDecision` while Pulse `store` already builds proposals via `buildProposalRow` + `THEME_LEVERS` → duplicate / fighting writers. | Loader / sensor / `mode:"restock"` are **compute-only**. Decisions are written only by the existing store proposal path once `THEME_LEVERS.restock = "restock_parcel"`. |
| Phase 12 allowed `mode:"restock"` **or** store for smoke, so the real bell+decision path might never be proven. | `mode:"restock"` = calibration / dry JSON only (before sensors). **Live smoke = `mode:"store"`** (sensor emits the item; store upserts bell + decision). |
| No FX / min charged-kg lock; missing weight or CNY price could invent landed math. | Core fallbacks match `parcelPlanMath.js` (`fxRate` **7.21**, `MIN_CHARGED_KG` **0.5**). Skip lines with `unit_weight_g <= 0` or missing/non-positive `unit_price_cny`; if candidates existed but none are fillable → one **warn** `empty_after_filters`. |
| Cover grain said "product/variant" vaguely; gated apply could run before bell link + planner panel. | Cover is **product-level** (same grain as the old helper); weight/price from last parcel mapping or `products.weight_g`. Phase 10 Depends includes UI phases **7 and 8**. |
| Shipping constants only as fallbacks; live fit ignored. | Loader **may** pass fitted `fixedCny` / `perKgCny` / `volumeFactor` / `fxRate` from recent `parcel_imports` (fail-open to Core fallbacks). No Baestao MCP. |

## What the third sweep fixed

| Gap after the second sweep | Fix |
|---|---|
| Migration prefix `20261224` collided with Plan 12 (`brain_support_drafts`). | Bumped to **`20261225_brain_restock_cover.sql`**. Phase 1 confirms that slot is free. |
| `buildNotificationRows` already spreads Plan 06 `scorePayload`; a naive payload replace would wipe `sku_score` / `score_state` / etc. | Phase 6 merge order locked: base keys → `item.payload` (lines/caps/url) → `scorePayload(...)` last so score meta wins its keys and restock lines survive. |
| Constraints still said "sensors/mode write rows"; Schedule still said "smoke". | Mode is compute-only; store writes. Schedule = on-demand calibrate. Done-when accepts honest warn outcomes. |

## What the 2026-12-07 dispatch polish fixed

| Gap | Fix |
|---|---|
| Gated phases said "Cursor Auto"; PROMPTS chained via `next.ps1 -Send` only; no `Auto-run-gated` line. | `**Auto-run-gated:** on` (Smojo CLI for 10–12 under standing go). Every phase uses `mark-phase.ps1 -Chain` / `Blocked` without `-Chain`. |
| How-to-execute omitted Smojo one-command promote. | Promote sets `**Auto-chain:** on` and keeps `**Auto-run-gated:** on`; How-to uses `"complete plan 13-restock-parcel"`. |

## Not this plan

- Placing a Baestao / 1688 / Alibaba order, or any spend.
- Trial-SKU sourcing (plan 19). This plan only reserves empty dollar/weight slots.
- Baestao MCP (parked until after this generator — `FUTURE.md`).
- eBay qty writes, listing edits, ads, or ending listings.
- A second profit number. Soft cash cap reads Orders-page profit (`v_order_summary_plus.profit_cents`).
- A new Edge Function. Extend `brain-ebay-pulse` modes + sensors. `config.toml` already has `brain-ebay-pulse` (`verify_jwt = false`).
- Replacing `parcel_planner_restock_suggestions` (leave the old 90d/raw-stock helper for the planner's existing list).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plan **06** Status starts with `Done` (scores + pulse home). Plan **05** logging (`brainLog.ts` / `THEME_LEVERS`) must exist — Phase 1 stops otherwise. Plan **08** revive board and Plan **11** push prefs are **soft** (fail-open). |
| Migration | `supabase/migrations/20261225_brain_restock_cover.sql` (`NOT APPLIED` header; **not** `20261224` — Plan 12 owns that day): (a) `public.brain_restock_cover(p_cover_days int default 45)` SECURITY INVOKER — **product-level** rows (same grain as `parcel_planner_restock_suggestions`): 30d units primary, 90d rate only when 30d units = 0, sellable = sum of `get_channel_sync_available_qty` over non-virtual-parent variants, skip `ebay_do_not_list`, exclude cancelled sales, return product id/code/name, sellable, units_30d/90d, days_of_cover, suggested_qty, unit_weight_g (last parcel mapping else `products.weight_g`), last_unit_price_cny, sell_price_usd; (b) `public.brain_restock_cash_cap()` — single-row `{ profit_30d_cents, soft_cap_usd }` from `v_order_summary_plus` where `order_date` in last 30d (`soft_cap_usd = min(500, max(0, profit_30d_cents/100*0.5))`); (c) optional `INSERT … ON CONFLICT` seed of theme `restock` into `brain_push_prefs` when that table exists. Revoke anon/public; grant execute to authenticated + service_role. Do **not** alter `parcel_planner_restock_suggestions`. |
| Cover formula | Default **45** days of cover. `per_day = units_30d/30` else `units_90d/90`. `days_of_cover = sellable / per_day`. Candidate when `per_day > 0` and `days_of_cover < p_cover_days` (0 sellable with rate counts). `suggested_qty = max(0, ceil(per_day * p_cover_days * 1.5) - sellable)` (same 1.5× buffer as the old helper). No single hard days-of-cover for every SKU beyond this per-SKU formula (`FUTURE.md` / foundation). |
| Stock | Admin sellable qty via `get_channel_sync_available_qty`. Never raw `product_variants.stock`. |
| Virtual bundles | Do not order a live virtual parent (`inventory_bundle_rules.rule_type = 'virtual_bundle'`). Order components. |
| Do-not-list | `products.ebay_do_not_list = true` stays off the generated list. |
| Stop restocking | When `v_brain_revive_board` exists: exclude SKUs where `next_action = 'propose_end'` **or** `package->>'stop_restocking' = 'true'`. If the view is missing, skip the filter (fail-open) and note it in dry_run JSON. |
| Scores | Prefer higher `brain_sku_scores` overall (platform `overall`) when expected profit/g is tied. Skip fill candidates whose overall state is `excluded`. Missing scores table → rank by profit/g only. |
| Math | Mirror `parcelPlanMath.js`: `shipCny = fixedCny + perKgCny * max(chargedKg, 0.5)`, `chargedKg = rawGrams * volumeFactor / 1000`. Core fallbacks ¥300 + ¥55/kg, volume **1.25×**, FX **7.21**. Loader may override with a fit from recent `parcel_imports` (fail-open). Expected unit profit uses Phase 1 label tiers + FVF 13.25% + fixed $0.40 + ad 8% unless caller overrides. |
| Line fail-safes | Skip any candidate with `unit_weight_g <= 0` or missing/non-positive `last_unit_price_cny` (never invent landed cost). Single unit whose physical or charged grams alone exceed 8500 → exclude with reason. |
| Hard cap | Refuse any proposal whose **physical or charged** grams exceed **8500**. Drop weakest profit-per-charged-gram lines until it fits. |
| Soft cap | `min($500, 50% of trailing 30d Orders profit USD)`. Missing or ≤ 0 profit → soft cap $0 → empty lines + one **warn** (reason `soft_cap_zero`). |
| Trials | Reserve **~$50** of the soft cap as 2–4 empty trial slots (no product ids). Plan 19 fills them. |
| Season | Inside a holiday window (~5 weeks lead): ~**25%** of proposal value is themed (owner band 25–50%). Nov–Feb may fill with beanie codes already named in `docs/plans/ebay/01-bundles` (KK-0001, KK-0016, KK-0017, KK-0022, KK-0035). Valentine's / July 4th stay empty themed slots unless tagged later. |
| Fill | Best expected profit per charged gram while profit stays **> 0**. Do not stop at the cheapest tiny box. |
| Output | One bell item, theme **`restock`** (never `stock_sync`), `proposeOnly: true`, id `restock-parcel`, dedupe `<ET-date>:restock-parcel`. Payload holds lines + caps + trial/themed slot counts + same-site Parcel Planner path. Act opens planner — **no Order / Confirm button**. |
| Quiet / warn | Zero cover candidates after stop/score filters → emit **nothing**. Soft-cap zero → **warn** `soft_cap_zero`. Candidates existed but every line failed weight/price/cap filters → **warn** `empty_after_filters`. Warns stay on the bell (Plan 11 push is action-only — no push spam). |
| Modes | **`mode:"restock"`** on `brain-ebay-pulse` (early-return after auth, before `runAllSensors`) is **compute-only** — returns proposal JSON / meta; `dry_run` changes nothing because nothing is written here. **`sensorRestockParcel`** inside `runAllSensors` feeds the daily **`mode:"store"`** path. Both call the same loader. Class: **light**. |
| Decision | **Do not** `insertDecision` from the loader or sensor. Store already upserts proposals via `buildProposalRow` once `THEME_LEVERS.restock = "restock_parcel"` (dedupe = bell key `<ET-date>:restock-parcel`, `usage_class` light, status `proposed`). Platform stamp stays whatever store already writes (`ebay` today) — do not invent a parallel writer. |
| Payload merge | In `buildNotificationRows`, keep Plan 06's optional `scoreCtx`. Build payload as `{ source, item_id, propose_only, generated_at, ...(item.payload \|\| {}), ...scorePayload(sku, scoreCtx) }` so restock lines land and score meta is not wiped. |
| Bell / push | `BELL_THEME_PAGES.restock = '/pages/admin/parcelImports.html#parcelPlanner'`. Seed prefs theme `restock` enabled when Plan 11 table exists. Confirm button stays **stock_sync-only**. |
| Ranking | If `HERO_THEMES` exists in `brainScoreCore.ts`, add `restock` (high score first) so filled parcels of winners float. |
| Schedule | No new cron. Existing pulse store is enough; `mode:"restock"` is on-demand **calibrate** only. |
| Function cap | Auto hit a 402 on 2026-12-05. Do not add a function. |

## Constraints

- Current helper `parcel_planner_restock_suggestions` (migration `20261115_parcel_plan_items.sql`) uses a 90-day window, raw stock, and `line_items_raw.product_id` joined to `products.code`. **Leave it.** Add the new functions beside it.
- Bell inserts are service-role only (`20261116_brain_notifications.sql`). **`mode:"store"`** writes rows from sensor items; `mode:"restock"` does not write; the browser does not insert.
- `buildNotificationRows` today stamps `source` / `item_id` / `propose_only` / `generated_at` (+ Plan 06 score meta when `scoreCtx` is passed). Phase 6 must merge optional `item.payload` **before** `scorePayload` so lines/caps/url land without wiping score keys.
- Theme must not be `stock_sync` — that theme gets a qty Confirm button in `js/shared/adminNav.js`.
- Orders profit can under-count if a query takes the latest 500 rows with no date filter (`PROFIT-SOT.md`). Cash-cap SQL **must** filter `order_date` for the last 30 days.
- Backorder / hack-order is site behavior when stock is 0 (`js/shared/kkAvailableStock.js`). No invented `products.backorder` column; proposal stays review-only.
- Deno is not required. Node 24 + erasable TS only in Core (no `enum` / `namespace` / parameter properties; zero `node:*` / Deno / HTTP imports in Core).
- Loader / sensor / `mode:"restock"` must not call `insertDecision` or upsert `brain_notifications` — that is the store path's job after `THEME_LEVERS` is wired.
- Do not run pulse / sensors / utils / adminNav edit phases beside another plan editing those files.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| How themed is a holiday parcel, and which holidays? | 25% of proposal value, ~5 weeks ahead. Holidays: Christmas, Valentine's, July 4th. |
| Which SKUs count as themed? | No season column required. Nov–Feb may fill 25% with beanie codes KK-0001, KK-0016, KK-0017, KK-0022, KK-0035. Valentine's / July 4th stay empty slots Justin fills. |
| Put do-not-list SKUs (site coins, TJ bag) on the generated list? | No. Add those by hand in Parcel Planner if the site needs them. |
| Last-30-day Orders profit missing or negative? | Soft cap $0. Warn + empty lines. No order. |
| Cover target days? | **45** (with 1.5× suggest buffer). |

## Shared files

Touches `supabase/functions/_shared/brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts` (THEME_LEVERS), optionally `brainScoreCore.ts` (HERO_THEMES), `brain-ebay-pulse/index.ts` (`mode:"restock"`), `js/shared/adminNav.js` (deep-link only), and `js/admin/parcelImports/ui/parcelPlanner.js`. Deploy redeploys `brain-ebay-pulse`. Does **not** edit `brain-safe-act`, `ebay-manage-listing`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   Wave 3 (Parallel A): phases 3 + 4 together (2 chats)
OK:   Wave 6 (Parallel B): phases 7 + 8 together (2 chats)
NOT:  solo beside anything; this plan beside another editor of brainPulseSensors.ts,
      brainPulseUtils.ts, brain-ebay-pulse/index.ts, or adminNav.js during those phases
```

Safe beside plan 14 or 15 **except** when those share `brain-safe-act` / bell files with an Active edit — Plan 13's adminNav phase only adds one `BELL_THEME_PAGES` key.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** on. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/brain-restock-selftest.mjs`. Do not require `deno check` or `deno test`. Pure Core: zero `Deno`, zero `https://`, zero `node:` imports.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. Self-test uses `--expect-error brain_restock_selftest_passed`.
- Deploy is `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `functions download` in the repo root.
- Pulse invoke: `node scripts/supabase/invoke-brain-pulse.mjs` with real `--mode` values (`restock`, `store`).
- Solo locks: `brain-ebay-pulse`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `js/shared/adminNav.js`. Serialize pulse edit/deploy with neighbors.
- Reserved migration prefix `20261225` (Plan 12 owns `20261224`). Phase 1 confirms free.
- Settled profit for cash cap: `v_order_summary_plus` filtered by `order_date` last 30d. Sellable qty via `get_channel_sync_available_qty` by product; skip live `virtual_bundle` parents. Fail-closed on `ebay_do_not_list !== false`.
- Theme `restock` on `PulseItem` / `THEME_LEVERS` = `restock_parcel`; `BELL_THEME_PAGES.restock` → Parcel Planner. Never reuse `stock_sync`.

## How to execute

1. Wait until plan **06** is `Done`. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 13-restock-parcel"`. Smojo verifies 06 is `Done` and no conflicting pulse/adminNav plan is `Active`, sets `**Status:** Active`, `**Auto-chain:** on`, and `**Auto-run-gated:** on`, updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/restock-parcel phase N` (one phase per chat; Waves 3 & 6 update `PHASES.md` atomically via `mark-phase.ps1`).
4. Gated phases 10–12 run under **Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI in each PROMPTS block.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#13-restock-parcel`](../INSPIRATION.md#13-restock-parcel). Sources: [`../inspiration/`](../inspiration/).


## Phase 1 findings

Recorded 2026-12-08 by Smojo (phase 1, solo). Read-only: no SQL applied, no product code changed, no marketplace or supplier call.

| Topic | Locked finding |
|---|---|
| Gate | `06-sku-score` Status = `Done (2026-12-07)`. `_shared/brainLog.ts` and `_shared/brainLogCore.ts` exist. Plan stays **Active** (README, `docs/plans/README.md`, `docs/plans/brain/README.md`, `docs/plans/roadmap.md`); **Auto-chain:** off, **Auto-run-gated:** on (unchanged). |
| Migration prefix | `20261225` is **free**. Neighbours on disk: `20261223_brain_push_prefs.sql`, `20261224_push_subs_lockdown.sql`, `20261226_brain_support_drafts.sql`. Use `supabase/migrations/20261225_brain_restock_cover.sql`. |
| Profit date column | `v_order_summary_plus.order_date` (verified live in information_schema alongside `profit_cents`). Cash cap filters `order_date >= now() - interval '30 days'`. View is security_invoker (`20261103_security_phase3_security_invoker_views.sql`). |
| Label tiers | `js/admin/ebayListings/profitPreview.js` `estimateLabelCost(weightG)`: ≤4 oz $4.85 · ≤8 oz $5.30 · ≤12 oz $5.75 · ≤15.99 oz $6.20 · ≤1 lb $6.50 · ≤2 lb $8.50 · ≤3 lb $9.75 · ≤4 lb $10.50 · ≤5 lb $11.25 · ≤10 lb $14.00 · ≤15 lb $18.00 · ≤20 lb $22.00 · ≤70 lb $35.00 · else null (skip). Plus FVF 13.25%, fixed $0.40, ad 8%. |
| Parcel math | `parcelPlanMath.js` `FALLBACK_MODEL = { fixedCny: 300, perKgCny: 55, volumeFactor: 1.25, fxRate: 7.21 }`, `MIN_CHARGED_KG = 0.5`; `shipCny = fixedCny + perKgCny * max(chargedKg, 0.5)`, `chargedKg = rawG * volumeFactor / 1000`; fit uses median volume ratio + latest FX. |
| Cover | Default **45** days with **1.5×** suggest buffer (same buffer as old helper). Product-level grain. |
| Old helper | `parcel_planner_restock_suggestions` (`20261115_parcel_plan_items.sql`): 90d window, raw `product_variants.stock` (active), joins `line_items_raw.product_id` to `products.code`, last mapping from parcel items (`unit_price_cny`, `item_weight_grams`). **Leave it unchanged.** |
| Sellable | `get_channel_sync_available_qty(p_variant_id uuid)` (`20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql`), granted authenticated + service_role. Virtual parents via `inventory_bundle_rules.rule_type = 'virtual_bundle'` (`20260920_inventory_phase10a_bundle_preview.sql`). `cancelled_before_ship` exists in order line data (`20260822_…`, `20261002_…`). |
| No invented columns | No season column, no `products.backorder` column. Themed slots use the named beanie codes / empty slots only. |
| Bell RLS | `brain_notifications`: authenticated = SELECT/UPDATE (admin policies); inserts are service_role only. Mode `restock` writes nothing; store path writes. |
| Pulse types | `PulseItem.theme` union today lacks `restock` (stock_sync, multi_buy, listing_health, ads, soft_profit, revive, velocity, support, gates, experiment, health, other) — Phase 6 adds `restock` + optional `payload`. `buildNotificationRows` already spreads `scorePayload(item.sku, scoreCtx)`. `runAllSensors(client)` is the sensor home. |
| Levers / ranking | `THEME_LEVERS` (`brainLogCore.ts`) has no `restock` yet → Phase 6 adds `restock: "restock_parcel"`. `HERO_THEMES = ["stock_sync", "velocity"]` in `brainScoreCore.ts` → add `restock`. |
| adminNav | `BELL_THEME_PAGES` (`js/shared/adminNav.js`) has no `restock` key; Confirm stays `stock_sync`-only (guards at the Confirm builder/handler). |
| Plan 08 (soft) | `v_brain_revive_board` present (`20261221_brain_revive_board.sql`, security_invoker) with `next_action` and `package`; comment names Plan 13 `stop_restocking` as a consumer. Filter: `next_action = 'propose_end'` or `package->>'stop_restocking' = 'true'`; fail-open if missing. |
| Plan 11 (soft) | `brain_push_prefs` present (`20261223_brain_push_prefs.sql`, `theme text UNIQUE`, `enabled` default true, seeded 10 themes, no `restock`). Phase 2 seeds `restock` with `ON CONFLICT (theme) DO NOTHING` inside an exists-check `DO` block. |
| Functions | `supabase/config.toml` has **18** `[functions.*]` blocks; `supabase/functions/` has 101 function dirs (excl. `_shared`). **Extend, do not add** — no new Edge Function (402 cap hit 2026-12-05). |
| Pulse modes | `brain-ebay-pulse/index.ts` modes today: send, store, score, evaluate, heartbeat, chat, support, preview. Home = **hybrid**: `mode:"restock"` compute-only early-return after auth + `sensorRestockParcel` in `runAllSensors` for daily `mode:"store"`. |
| Usage class | **light**. No new cron. |

## Loader + payload keys (Phase 5)

Loader: `supabase/functions/_shared/parcelProposal.ts` -> `buildRestockParcelProposal(supabase, { coverDays?, now?, rates?, skipFit? })` returns `{ item, meta }`. Compute-only (selects + read-only RPCs; zero writes, `meta.writes = 0`). Phase 6 `mode:"restock"` and `sensorRestockParcel` both call it.

- `item: null` -> quiet (zero cover candidates after stop_restocking / score-excluded filters), or RPC error (`meta.status = "error"`, `meta.error`).
- `severity: "warn"` -> `payload.reason` = `soft_cap_zero` or `empty_after_filters`, `lines: []`.
- `severity: "action"` -> `theme: "restock"`, `id: "restock-parcel"`, `proposeOnly: true`.

| Payload key | Meaning |
|---|---|
| `lines[]` | `{ product_id, code, name, qty, unit_weight_g, unit_price_cny, sell_price_usd, landed_usd, expected_profit_usd, line_profit_usd, themed, score_overall }` (per-unit landed/profit; `line_profit_usd` = per-unit x qty) |
| `physical_g` | Total raw parcel grams (<= 8500) |
| `charged_g` | Raw grams x volume factor (<= 8500) |
| `cash_usd` | Items + full shipping, USD |
| `soft_cap_usd` | min(500, 0.5 x trailing-30d Orders profit) |
| `trial_slots[]` | Empty trial slots `{ kind: "trial", budget_usd }` (count = length) |
| `themed_slots[]` | Empty themed slots `{ kind: "themed", budget_usd, holiday? }` (count = length) |
| `url` | `/pages/admin/parcelImports.html#parcelPlanner` |
| `reason?` | Warn reason only (`soft_cap_zero` / `empty_after_filters`) |

Fail-open sources (noted in `meta.sources` / `meta.notes`): shipping fit from the 20 newest non-voided `parcel_imports` (same columns + least-squares as `parcelPlannerApi` / `parcelPlanMath.fitShippingModel`; missing pieces fall back to 300 / 55 / 1.25 / FX 7.21), `brain_sku_scores` `platform = 'overall'` (higher score wins ties; `state = 'excluded'` skipped), `v_brain_revive_board` stop filter (`next_action = 'propose_end'` or `package->>'stop_restocking' = 'true'`, matched on `sku` = product code; skipped with a note if the view is missing).

## Amendment, plan 73 (2026-12-27)

The separate Brain restock panel on Parcel Planner was removed. The `restock` bell still opens Plan Next Parcel. Crew drafts now live as `source = 'brain'` rows in that plan. See [`73-crew-parcel-draft-and-incoming`](../73-crew-parcel-draft-and-incoming/README.md) and [`docs/ops/brain-restock-parcel.md`](../../../ops/brain-restock-parcel.md).
