# KK Brain — crew parcel draft and incoming parcels

**Goal:** The crew builds the next parcel directly in **Plan Next Parcel** instead of in a separate read-only panel, counts stock already on the way, and lists what it cannot price so Justin can fill it with one typed ¥ quote. Once Justin orders, a new **Incoming** work-area tab tracks each parcel from "ordered" to "received" with tracking, ETA and a provisional landed cost per item, so margins are known before the stock lands. The crew never orders, never pays, never logs into 1688 or Baestao, never calls 1688, and never changes stock.

**Done when:** (1) the daily store run writes the crew's draft as `source = 'brain'` rows in `parcel_plan_items`, changing only its own untouched planned rows and never editing, re-adding or removing Justin's rows or rows he edited; (2) restock cover counts units already on the way (ordered plan rows + unreceived approved imports), so nothing ordered is proposed again; (3) the ¥ price ladder is last parcel import line → Justin's saved quote for the product → **Needs data** (listed at the top of the plan tab with a ¥ quote box); (4) **Mark ordered** turns selected plan rows into an **Incoming** parcel with tracking, status, ETA and provisional landed cost, linked to the parcel import when the Baestao export is uploaded and to plan 31 tracking from then on; (5) the separate Brain restock panel is removed and the two broken activity links are fixed; (6) selftests, a live-DB dry run, the live proof, docs and indexes are done; every PHASES row is Done.

**Status:** Not started

**Auto-chain:** off

**Gated phases:** 9 (deploy, turn on the crew draft, first live draft, scoped push). Justin's go for the crew to write the plan was given 2026-12-22 (Owner decisions below), so phase 9 does not re-ask for that; it still runs only in its own chat.

**Auto-run-gated:** off

**Depends:** Plans **13** (restock parcel, Done), **19** (new-item sourcing + ban-risk policy, Done), **31** (parcel tracking / door time / receive checklist, Done), **65** (true-profit floor, Done).

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · restock [`../13-restock-parcel/README.md`](../13-restock-parcel/README.md) · ops [`../../../ops/brain-restock-parcel.md`](../../../ops/brain-restock-parcel.md) · sourcing [`../19-new-item-sourcing/README.md`](../19-new-item-sourcing/README.md) · ban-risk [`../../../ops/brain-research-ban-risk.md`](../../../ops/brain-research-ban-risk.md) · parcel automation [`../31-parcel-automation/README.md`](../31-parcel-automation/README.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

**Number note:** Plan **73** was free on 2026-12-22 (`docs/plans/brain/` ends at `72-winner-cloning-and-impression-growth`). Migration prefix **`20270261`** follows plan 72's `20270260_brain_growth.sql`; phase 1 confirms it is free.

## Owner decisions (Justin, 2026-12-22, planning chat)

| Decision | Effect on this plan |
|---|---|
| **1688 stays off.** Not ready to spend money on the Apify 1688 actor. | No Apify or 1688 call anywhere in this plan. The ban-risk policy is unchanged (actor still not approved). Supplier lookup, cheaper-supplier checks, new-variant and bundle suggestions move to **Deferred** below. Missing ¥ prices are filled by Justin's typed quote instead (paste-in rule, already allowed). |
| **Go-ahead for the crew to write and fill Plan Next Parcel.** | Phase 9 turns `auto_draft_enabled` on after deploy and the live dry run, without asking again. The ownership rules below still hold (the crew never touches Justin's rows). |
| **Plan only; do not promote or start yet.** | Status stays Not started; Auto-chain off. |

## Why (owner 2026-12-22)

Justin found the Plan Next Parcel list full of six-week-old rows he did not remember adding and assumed the crew had put them there. It had not: the crew's draft lives in a separate read-only "Brain restock proposal" box and nothing it proposes reaches the plan. That same day the draft was empty because both low-cover SKUs (KK-0035, KK-0046) had no ¥ price: the only price source is a past parcel import line matched to the product, and neither was ever matched. Justin wants the crew to put its draft straight into the plan, and an **Incoming** tab for parcels already ordered (the AirTag holder and two challenge coins are on the way now), with tracking, ETA, and cost per item before stock is updated.

## Facts checked 2026-12-22 (this planning chat)

| Fact | Where |
|---|---|
| Only the browser page writes `parcel_plan_items` (`parcelPlannerApi.js` insert / update / delete / `markPlanItemsOrdered`). No Edge function, cron or SQL function writes it. Statuses: `planned`, `ordered`, `removed`. | `js/admin/parcelImports/api/parcelPlannerApi.js`, `supabase/migrations/20261115_parcel_plan_items.sql` |
| On 2026-12-22 Justin had the 14 planned rows cleared: AirTag holder + both coins set to `ordered` (in transit, not received), the other 11 set to `removed`. | DB, this chat |
| The crew's draft is a `brain_notifications` row (theme `restock`), computed by `buildRestockParcelProposal` (compute-only, writes 0) inside the daily `mode:"store"` run. The 2026-12-22 row: `warn`, `empty_after_filters`, soft cap $17.18, 2 trial slots ($4.30 each), 1 Christmas themed slot ($2.15). | `supabase/functions/_shared/parcelProposal.ts`, `parcelProposalCore.ts` |
| `brain_restock_cover(45)` today returns KK-0035 (0 on hand, 2 sold in 90 d) and KK-0046 (1 on hand, 2 sold in 30 d); both have weight but `last_unit_price_cny` null. Price comes only from `parcel_import_item_mappings` → `parcel_import_items.unit_price_cny`. Cover counts **sellable stock only**, not units on the way. | `supabase/migrations/20261225_brain_restock_cover.sql` |
| `products`: 78 active, 58 have a `detail.1688.com` supplier_url, 70 have `unit_cost` (a landed USD figure that already includes shipping, so it is not a ¥ unit price). 255 active variants. | DB |
| Plan 31 tables `brain_parcel_tracking` and `brain_parcel_receipts` exist but have **0 rows**; tracking is keyed to `parcel_import_id`, which exists only after the Baestao export is uploaded. There is no record of a parcel between "ordered" and "export uploaded". | DB, plan 31 README |
| A "Needs data before Brain can propose" list was added to the Brain restock panel in this chat (uncommitted, `parcelPlanner.js` + `parcelPlannerApi.js`). Phase 6 moves it to the top of the plan tab. | this chat |
| `activityChoiceKind.js` links `parcel_fillable` to `/pages/admin/parcel-planner.html` and `parcel_receive` to `/pages/admin/parcel-import.html`; neither page exists. | `js/admin/brain/activityChoiceKind.js` lines 40–44 |

## Not this plan

- Any 1688, Apify or other supplier-site call (Owner decisions; see Deferred).
- Placing, paying for, or changing a supplier or Baestao order. Logging into 1688 or Baestao. A Baestao MCP.
- Changing stock or channel quantities. Receiving stays the existing person's tap on `parcel-receive.html` (plan 31).
- Writing `products.unit_cost`. The CPI approve RPC `approve_parcel_import_cpi` stays the only writer; provisional costs are shown, not saved onto products.
- Creating a listing, a variant or a bundle listing.
- Changing plan 13's caps (8.5 kg, soft cash cap, trial reserve, holiday share) or `parcelPlanMath.js`.
- A carrier tracking API. Tracking numbers and statuses are typed by Justin (phase 1 checks whether any tracking API already exists; default manual).
- New Edge functions. The new mode goes on `brain-ebay-pulse`.

## Locked decisions (owner 2026-12-22)

Pillar 1 — the crew drafts inside Plan Next Parcel

| Topic | Decision |
|---|---|
| One list | The crew writes its draft as rows in `parcel_plan_items` with `source = 'brain'`. Justin's rows are `source = 'manual'` (existing rows backfill to `manual`). The separate Brain restock panel is removed in phase 6; the bell row stays as the notification. |
| Ownership | The crew inserts, updates and removes **only** its own rows with `status = 'planned'` and `owner_edited = false`. When Justin edits qty / price / weight / variant on a crew row, `owner_edited` flips true and the crew never changes that row again. Justin's rows are never touched. |
| Dismiss | When Justin removes a crew row, it becomes `removed` with `dismissed_until` = now + `dismiss_snooze_days` (14); the crew does not re-add that product (and variant) before then unless cover drops below half of the cover target. |
| Refresh | The daily `mode:"store"` run (existing cron) recomputes the draft and applies a diff by (`product_id`, `variant_label`): add new lines, change qty / price on untouched crew rows, remove untouched crew rows that are no longer proposed. Idempotent: a second run the same ET day changes nothing. `auto_draft_enabled` ships **false** in the migration; phase 9 turns it on (owner go 2026-12-22). |
| Caps | Plan 13 caps are unchanged and apply to crew rows plus Justin's planned rows together (one parcel): 8,500 g physical and charged, soft cash cap `min($500, 50% of 30-day profit)`, trial reserve, holiday share. When Justin's rows already use the cap, the crew adds nothing and says so in the bell detail. |
| Inbound counts as cover | Cover = sellable + units on the way: `ordered` plan rows and rows on an open incoming parcel (by `product_id`) + unreceived units on approved imports (`v_brain_sku_inbound`, plan 31). A product already on the way is not proposed again. New function `brain_restock_cover_v2`, not an edit of v1; phase 1 lists every consumer of v1 first. |
| ¥ price ladder | (1) last parcel import line matched to the product (today's rule); else (2) Justin's saved quote for the product (`brain_product_quotes`, newest, within `quote_max_age_days` 180); else (3) **Needs data**. `products.unit_cost` is never converted to a ¥ price. Every crew row stores `price_source` (`parcel_history` / `owner_quote`). |
| Weight | Last parcel import line, else `products.weight_g`, else Needs data. |
| Needs data | Listed above the plan table: product, sold 30 d / 90 d, on hand, suggested qty, what is missing, the product's supplier link (opened by Justin, never fetched), and a **¥ quote** box (unit ¥, optional seller freight ¥, optional weight g). Saving writes a `brain_product_quotes` row; the next store run (or a **Refresh draft** button calling `parcel_draft`) uses it. |
| Owner quotes | `brain_product_quotes`: `product_id`, `unit_price_cny`, `seller_freight_cny`, `weight_g`, `note`, `created_at`, `created_by`. Admin insert / select through the page. Quotes are history; the newest wins. They do not change `products` or past imports. |

Pillar 2 — Incoming parcels

| Topic | Decision |
|---|---|
| Tab | New **Incoming** tab in the Parcel Imports **Work Area** (after Plan Next Parcel). One card per incoming parcel: name, ordered date, status, tracking number and shipper, ETA, lines (item, qty, ¥, provisional landed $/unit, expected margin), link to its parcel import once uploaded, and a button to the receive checklist (`parcel-receive.html`). |
| Mark ordered | In Plan Next Parcel, selecting rows and tapping **Mark ordered** asks for a parcel name (default "Parcel YYYY-MM-DD") and creates or picks an open `brain_incoming_parcels` row; the rows become `status = 'ordered'` with `incoming_parcel_id` and `ordered_at`. The 3 rows set to `ordered` on 2026-12-22 are attached to one incoming parcel in phase 9 (Justin names it then, default "Parcel 2026-12-10"). |
| Statuses | `ordered` → `at_warehouse` → `shipped` → `delivered` → `received`, or `cancelled`. Justin sets them; `received` is set automatically when the linked import has `inventory_received_at`. |
| Tracking | Saved on the incoming parcel. When the parcel import is linked, tracking is mirrored into plan 31's `brain_parcel_tracking` through the existing `parcel_tracking_save` path, so plan 31's late scan and receive-gap bells keep working from one source. |
| ETA | Before shipping: `ordered_at` + median days from order to warehouse-ship (from history once 3 parcels exist; default `warehouse_days_default` 7) + plan 31 door days. After `shipped`: plan 31 door time. Shown as a date with "estimate". |
| Provisional cost | Per line: (¥ unit × qty + seller freight) / FX + its share of estimated shipping by charged weight (Parcel Planner math), shown as $/unit with the margin at the current sell price. Saved on the plan row (`provisional_landed_usd`). On CPI approve, the Incoming card shows estimate vs actual per line and keeps the delta (`actual_landed_usd`). `products.unit_cost` is not written. |
| Link to import | When a Baestao export is uploaded, the Incoming tab offers to link it to an open incoming parcel (match by product mappings; Justin confirms). |

General

| Topic | Decision |
|---|---|
| Config | New `public.brain_parcel_draft_config` (one row `id = 1`): `auto_draft_enabled` false, `dismiss_snooze_days` 14, `quote_max_age_days` 180, `warehouse_days_default` 7. Admin SELECT, service ALL, anon revoked. |
| Tables | `parcel_plan_items` gains `source`, `owner_edited`, `dismissed_until`, `line_kind` (`restock` / `trial` / `manual`), `price_source`, `weight_source`, `brain_reason` (jsonb: cover, sales), `incoming_parcel_id`, `ordered_at`, `provisional_landed_usd`, `actual_landed_usd`. New `brain_incoming_parcels`, `brain_product_quotes`, `brain_parcel_draft_config`. RLS like `parcel_plan_items` (admin all through the page) except config (admin SELECT, service ALL). |
| Do-not-list | `products.ebay_do_not_list = true`, frozen coins, and backorder SKUs are never proposed by the crew. Justin may still add them by hand. |
| Kill switch | Every crew write checks `brain_settings.acts_enabled`; unreadable = no write. |
| Bell | Plan 13's `restock` bell row stays and links to Plan Next Parcel; its title reflects what the crew did ("Crew added 3 lines to the next parcel", or "2 products need a ¥ price"). No new theme. |
| Parallel | Up to 3 chats where PHASES allows. Edits to `brain-ebay-pulse/index.ts`, `parcelProposal*.ts`, `brainPulseSensors.ts`, `parcelPlanner.js`, `pages/admin/parcelImports.html` are `solo`. |

## Deferred (owner 2026-12-22: 1688 off, not ready to spend)

Not built by this plan. Kept so a later plan can pick it up when Justin opts in:

- **1688 supplier data** through the Apify actor `crawleast/1688-image-search-scraper` (detail mode on our own supplier links: price tiers, MOQ, colors / styles with stock, weight; limited image search). Pricing seen 2026-12-22: ≈$0.01 per run that delivers + ≈$0.0045 per offer detail; image search charged only on a match. Needs a written risk accept in `docs/ops/brain-research-ban-risk.md` (actor is listed Not allowed) and a monthly cap.
- **Cheaper-supplier suggestions** on crew rows (≥ 15% and ≥ ¥1 cheaper landed, MOQ ≤ qty, "verify same item", Justin's tap to switch).
- **New-variant suggestions** for proven sellers (≥ 3 sold in 90 days, at or above the plan 65 floor) from colors the supplier sells and we do not stock, paid from the trial reserve; **2-color bundle ideas** for plan 53.
- The `brain_product_quotes` table and `price_source` column are designed so a cached 1688 price can slot in as one more ladder step later without changing Pillar 1.

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` imports under `supabase/functions`. Never print secrets. Back up before editing uncommitted files; never delete them.
- `parcelPlanner.js` and `parcelPlannerApi.js` already carry an uncommitted change from 2026-12-22 (Needs-data list): back them up before phase 6 and keep that behavior.
- Do not touch plan 20 files, `products.html`, `listingDraft.js`, plan 52's receive trigger, or `parcelPlanMath.js`.
- No phase calls an outside service or spends money.

## Parallel chats

```text
OK:   phases 2, 3, 4 together (new files only), Depends met
OK:   phases 6 and 7 together (parcelPlanner.js vs parcelImports.html + new incoming files)
NOT:  5 beside anything (brain-ebay-pulse, parcelProposal.ts); 8 or 9 beside anything
```

## How to execute

1. Leave Status Not started until Justin promotes it. Phase 1 flips this README, `docs/plans/README.md`, `docs/plans/brain/README.md` and `roadmap.md` to Active and records findings.
2. One phase per chat: `Do KK brain/crew-parcel-draft-and-incoming phase N`.
3. Phase 9 deploys, turns the crew draft on (owner go 2026-12-22), and pushes this plan's files only.
4. Close (phase 10) marks this README, both indexes and the roadmap Done.
