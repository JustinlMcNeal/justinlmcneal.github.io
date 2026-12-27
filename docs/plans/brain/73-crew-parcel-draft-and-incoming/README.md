# KK Brain — crew parcel draft and incoming parcels

**Goal:** Crew drafts the next parcel in **Plan Next Parcel**, counts stock on the way, and lists unpriced products so Justin can type a ¥ quote. After he orders, an **Incoming** tab tracks each parcel to received (tracking, ETA, provisional landed cost). Crew never orders, pays, logs into 1688/Baestao, calls 1688, or changes stock.

**Done when:** (1) daily store run writes crew draft as `source='brain'` in `parcel_plan_items`, only its untouched planned rows; (2) cover counts units on the way; (3) ¥ ladder: last import line → Justin's quote → **Needs data** + quote box; (4) **Mark ordered** creates an Incoming parcel (tracking, status, ETA, provisional cost) linked to the import and plan 31 tracking; (5) Brain restock panel gone; two activity links fixed; (6) selftests, live-DB dry run, live proof, docs, indexes Done.

**Status:** Active
**Auto-chain:** off
**Gated phases:** 5 (deploy, crew draft on, first live draft, scoped push). Owner go 2026-12-22; phase 5 does not re-ask; still its own chat.
**Auto-run-gated:** off
**Depends:** 13, 19, 31, 65 (Done). Migration prefix **`20270262`** (plan locked `20270261`; phase 1 found that prefix taken by `20270261_brain_item_specifics_auto_cron.sql`).

**Links:** [PHASES.md](PHASES.md) · [13](../13-restock-parcel/) · [ops](../../../ops/brain-restock-parcel.md) · [19](../19-new-item-sourcing/) · [ban-risk](../../../ops/brain-research-ban-risk.md) · [31](../31-parcel-automation/) · [DO-NOT-LIST](../01-foundation/DO-NOT-LIST.md)

## Owner decisions (2026-12-22)

- **1688 stays off.** No Apify/1688 call. Ban-risk unchanged. Supplier / cheaper-supplier / new-variant / bundle ideas → Deferred. Missing ¥ = Justin's typed quote.
- **Crew may write Plan Next Parcel.** Phase 5 turns `auto_draft_enabled` on after deploy + dry run; do not re-ask. Crew never touches Justin's rows.
- **Plan only; do not promote yet.** Status Not started; Auto-chain off.

## Why (2026-12-22)

Plan Next Parcel had six-week-old rows Justin did not remember adding. Crew draft lived in a separate read-only Brain restock box and never reached the plan. That day the draft was empty: KK-0035 and KK-0046 had no ¥ price (only a matched past import line). Justin wants the crew draft in the plan, plus Incoming for parcels already ordered (AirTag holder + two challenge coins then in transit). Planning facts live in PHASES phase 1; phase 1 re-checks them.

## Not this plan

1688/Apify/supplier-site calls. Place/pay/change a supplier or Baestao order; login; Baestao MCP. Stock or channel qty (receiving stays `parcel-receive.html`). Writing `products.unit_cost` (`approve_parcel_import_cpi` stays the only writer). Creating a listing, variant, or bundle. Changing plan 13 caps or `parcelPlanMath.js`. Carrier tracking API (default manual). New Edge functions (`parcel_draft` on `brain-ebay-pulse`).

## Locked decisions (2026-12-22)

**Pillar 1 — crew drafts inside Plan Next Parcel**

- **One list:** Crew rows `source='brain'`; Justin's `source='manual'` (backfill `manual`). Restock panel removed in phase 3; bell stays.
- **Ownership:** Crew touches only its `status='planned'` and `owner_edited=false` rows. Justin edit of qty/price/weight/variant sets `owner_edited`; crew never changes that row again. Justin's rows never touched.
- **Dismiss:** Remove crew row → `removed` + `dismissed_until` = now + `dismiss_snooze_days` (14). No re-add of that product+variant until then unless cover < half target.
- **Refresh:** Daily `mode:"store"` diffs by (`product_id`,`variant_label`): add, change qty/price on untouched crew rows, remove stale untouched crew rows. Idempotent same ET day. `auto_draft_enabled` ships **false**; phase 5 turns it on.
- **Caps:** Plan 13 caps on crew + Justin planned rows together: 8,500 g physical and charged, soft cash `min($500, 50% of 30-day profit)`, trial reserve, holiday share. If Justin's rows fill the cap, crew adds nothing and says so in the bell.
- **Inbound cover:** Cover = sellable + on the way (`ordered` plan rows + open incoming rows by `product_id` + unreceived approved-import units via `v_brain_sku_inbound`). On-the-way products not proposed again. New `brain_restock_cover_v2`; do not edit v1; phase 1 lists every v1 consumer.
- **¥ ladder:** (1) last matched import line; else (2) newest `brain_product_quotes` within `quote_max_age_days` 180; else (3) **Needs data**. Never convert `products.unit_cost` to ¥. Store `price_source` (`parcel_history`/`owner_quote`).
- **Weight:** Last import line, else `products.weight_g`, else Needs data.
- **Needs data:** Above the plan table: product, sold 30d/90d, on hand, suggested qty, missing fields, supplier link (Justin opens; never fetched), **¥ quote** box (unit ¥, optional seller freight ¥, optional weight g) → `brain_product_quotes`. Next store run or **Refresh draft** (`parcel_draft`) uses it.
- **Owner quotes:** `brain_product_quotes`: `product_id`, `unit_price_cny`, `seller_freight_cny`, `weight_g`, `note`, `created_at`, `created_by`. Admin insert/select. Newest wins. Do not change `products` or past imports.

**Pillar 2 — Incoming parcels**

- **Tab:** **Incoming** in Parcel Imports Work Area after Plan Next Parcel. Card: name, ordered date, status, tracking+shipper, ETA, lines (item, qty, ¥, provisional $/unit, expected margin), import link, receive-checklist (`parcel-receive.html`).
- **Mark ordered:** Select rows → name (default "Parcel YYYY-MM-DD") → create/pick open `brain_incoming_parcels`; rows `ordered` + `incoming_parcel_id` + `ordered_at`. The 3 rows ordered 2026-12-22 attach in phase 5 (Justin names; default "Parcel 2026-12-10").
- **Statuses:** `ordered`→`at_warehouse`→`shipped`→`delivered`→`received`, or `cancelled`. Justin sets them; `received` auto when linked import has `inventory_received_at`.
- **Tracking:** On the incoming parcel. When import linked, mirror to plan 31 `brain_parcel_tracking` via `parcel_tracking_save` so late-scan and receive-gap bells keep one source.
- **ETA:** Before ship: `ordered_at` + median order-to-warehouse-ship days (history once 3 parcels; default `warehouse_days_default` 7) + plan 31 door days. After `shipped`: plan 31 door time. Date + "estimate".
- **Provisional cost:** (¥ unit × qty + seller freight)/FX + charged-weight share of estimated shipping (Parcel Planner math); $/unit and margin at current sell price. Save `provisional_landed_usd`. On CPI approve, show estimate vs actual; keep `actual_landed_usd`. Do not write `products.unit_cost`.
- **Link to import:** On Baestao export upload, offer to link to an open incoming parcel (match product mappings; Justin confirms).

**General**

- **Config:** `brain_parcel_draft_config` row `id=1`: `auto_draft_enabled` false, `dismiss_snooze_days` 14, `quote_max_age_days` 180, `warehouse_days_default` 7. Admin SELECT, service ALL, anon revoked.
- **Tables:** `parcel_plan_items` + `source`, `owner_edited`, `dismissed_until`, `line_kind` (`restock`/`trial`/`manual`), `price_source`, `weight_source`, `brain_reason` jsonb, `incoming_parcel_id`, `ordered_at`, `provisional_landed_usd`, `actual_landed_usd`. New `brain_incoming_parcels`, `brain_product_quotes`, `brain_parcel_draft_config`. RLS like `parcel_plan_items` except config.
- **Do-not-list:** Never propose `ebay_do_not_list`, frozen coins, or backorder SKUs. Justin may add them by hand.
- **Kill switch:** Every crew write checks `brain_settings.acts_enabled`; unreadable = no write.
- **Bell:** Plan 13 `restock` bell stays, links to Plan Next Parcel; title reflects crew action ("Crew added 3 lines to the next parcel" / "2 products need a ¥ price"). No new theme.
- **Parallel:** All five phases `solo` (shared pulse / planner / page files).

## Deferred (1688 off)

Later plan if Justin opts in: Apify actor `crawleast/1688-image-search-scraper` (detail on our supplier links; limited image search; actor listed Not allowed — needs written risk accept in `docs/ops/brain-research-ban-risk.md` + monthly cap; 2026-12-22 ≈$0.01/run + ≈$0.0045/offer; image search charged only on a match); cheaper-supplier suggestions (≥15% and ≥¥1 cheaper landed, MOQ ≤ qty, "verify same item", Justin tap); new-variant suggestions for proven sellers (≥3 sold/90d, ≥ plan 65 floor) from supplier colors we do not stock, paid from trial reserve; 2-color bundle ideas for plan 53. Quotes + `price_source` can take a cached 1688 price as one more ladder step later.

## Constraints

SQL via `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets. Back up uncommitted files; never delete them. Back up `parcelPlanner.js` / `parcelPlannerApi.js` before phase 3 (uncommitted 2026-12-22 Needs-data edits; keep that behavior). Do not touch plan 20 files, `products.html`, `listingDraft.js`, plan 52 receive trigger, or `parcelPlanMath.js`. No phase calls an outside service or spends money.

## How to execute

Leave Not started until Justin promotes. Phase 1 flips this README, both indexes, and roadmap to Active and records findings. `Do KK brain/crew-parcel-draft-and-incoming phase N`. Mid-phase checkpoint per `plans.mdc`. Phase 5 gated: deploy, crew draft on (go 2026-12-22), scoped push of this plan's files only. Close in phase 5 marks this README, both indexes, and roadmap Done.

## Phase 1 findings

Run 2026-12-27 (phase 1). Live SELECT via `brain-exec-sql` was **not** run: this environment has no `SUPABASE_DB_PASSWORD` / `SUPABASE_DB_URL` / `.env`. File facts below were re-checked in the repo. Live row counts from 2026-12-22 stay unverified here.

- **(a) Consumers.** `brain_restock_cover`: `parcelProposal.ts` RPC, `parcelPlannerApi.js` `fetchBrainRestockCover`, `scripts/supabase/brain-restock-*.sql`, `scripts/brain/32-seasonal-engine-p9-selftest.mjs`. `brain_restock_cash_cap`: `parcelProposal.ts` + restock SQL checks. `parcel_plan_items`: only `js/admin/parcelImports/api/parcelPlannerApi.js` writes (select/insert/update/delete/`markPlanItemsOrdered`); `v_brain_cashflow_30d` reads `status = 'planned'` goods + freight. New columns are additive; v1 function is unchanged.
- **(b) `v_brain_sku_inbound`.** Columns: `product_id`, `sku`, `product_variant_id`, `parcel_import_id`, `parcel_id`, `approved_at`, `inbound_units`, `tracking_status`, `expected_door_at`. Keys by `product_id` (and variant). Plan 31 migration `20270218b_brain_parcel_views.sql`.
- **(c) `parcel_tracking_save`.** `validateTrackingInput` requires uuid `parcel_import_id`, status in `label_created|in_transit|delivered|exception|unknown`, shipper lowercased, `arrived_at >= shipped_at`. Page path: `js/admin/parcelReceive/api/parcelApi.js` `invokePulse`. Callable for a linked import once `parcel_import_id` exists.
- **(d) `approve_parcel_import_cpi(p_import_id, p_idempotency_key)`** returns `{ import_id, approved, already_approved, products_updated, variants_updated, rows_applied, rows_excluded }`. Actual landed per line lives on `parcel_import_cost_allocations.landed_cpi_usd` (`allocation_run_type = 'final'`), joined by mapping `product_id`.
- **(e) Store / bell.** Daily `mode:"store"` runs `runAllSensors` → `sensorRestockParcel` → `buildRestockParcelProposal` (compute-only). Store writes the `restock` bell. `parcel_draft` hooks after that sensor, before store persist. Mode `restock` stays compute-only.
- **(f) Tracking API.** Plan 31 tracking is manual. Shippo tracking is outbound labels (`shippo-webhook`), not inbound Baestao parcels. Default remains manual.
- **(g) ETA history.** `parcel_imports` has `imported_at` and `approved_at`, no supplier order date. Plan 31 door days: shipper median when ≥ 3 delivered tracking rows, else 7 (`v_brain_parcel_door_time`). Live tracking-row count unverified (no DB).
- **(h) Frozen / backorder.** Frozen coins used by plans 65/72: `KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`, `KK-0067`, `KK-0069`, `KK-0067-0069B` (photo coverage also lists `KK-0067B`). Backorder: `products.site_only_backorder`. Do-not-list: `products.ebay_do_not_list`.
- **(i) Prefix.** `20270261` is **not** free (`20270261_brain_item_specifics_auto_cron.sql`). Next free prefix `20270262`. Migration file: `supabase/migrations/20270262_brain_parcel_draft.sql`.
- **Needs-data edits.** The 2026-12-22 Needs-data list **is on main** in `parcelPlanner.js` (`brainMissingDataHtml`) and `parcelPlannerApi.js` (`fetchBrainRestockCover`).
- **Broken activity links (still present).** `activityChoiceKind.js` `parcel_fillable` → `/pages/admin/parcel-planner.html`; `parcel_receive` → `/pages/admin/parcel-import.html`. Bell restock already opens `/pages/admin/parcelImports.html#parcelPlanner`.
