# KK Brain crew parcel draft and incoming — phases

Authoring bar: [../../../plan-authoring.md](../../../plan-authoring.md). Plan: [README.md](README.md). Rewritten 2026-12-27 from the 2026-12-22 10-phase 3-file draft; scope unchanged. Auto-chain off. Gated phase **5**. No new Edge function (mode `parcel_draft` on `brain-ebay-pulse`). SQL through `brain-exec-sql`; no `supabase db push`. No supplier order, payment, login, 1688 / Apify call, stock change, or `products.unit_cost` write in any phase.

Every phase: read README locks + [DO-NOT-LIST.md](../01-foundation/DO-NOT-LIST.md). Do not reopen Locked decisions. Never print secrets. Back up any uncommitted file before editing it. Mark Done only when Exit is true.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Findings, schema, and cores | Done (2026-12-27 — findings + `20270262` schema files + Node cores) | Owner promote | solo | Promote indexes; read-only findings; write NOT APPLIED migration + SQL scripts; pure draft-merge and incoming cores + selftests | Findings in README; indexes Active; migration files exist; both Node selftests exit 0 | Apply SQL; deploy; edit v1 cover or `parcelPlanMath.js` |
| 2 | Draft writer | In progress (checkpoint: writer + selftest landed; next: apply `20270262` and live dry run — no DB credentials in this environment) | 1 | solo | Apply migration; wire cover v2 + price/weight ladders; add `parcel_draft` mode; writer selftest; live dry run | Migration applied; selftests exit 0; live dry run lists the diff with zero writes | Deploy; turn a flag on |
| 3 | Plan Next Parcel + Incoming UI | In progress (checkpoint: UI files landed; next: signed-in fixture proof after migration apply) | 2 | solo | Crew rows, Needs data + quote box, Mark ordered, Incoming tab, activity-link fixes; remove Brain restock panel | Signed-in pages work on fixtures; checks pass; fixtures cleaned up | Deploy functions; change caps; receive stock; write `products.unit_cost` |
| 4 | Selftests + live-DB dry run | In progress (checkpoint: offline `73-*` suites pass; next: live cover/diff tables in `EVIDENCE.md`) | 3 | solo | Run every `73-*` suite, touched plan 13/31/37 suites, SQL selftest; dry-run `parcel_draft`; write `EVIDENCE.md` | `EVIDENCE.md` tables; all suites exit 0; zero writes | Deploy; turn flags on |
| 5 | **GATED** Deploy, crew draft on, docs, close | Not started | 4 | solo | Deploy `brain-ebay-pulse`; attach the 3 ordered rows; turn draft on; one real run; scoped push; ops docs; close indexes | Live rows recorded; flag on; push done; docs exist; four Status values Done | Call 1688 / Apify; order or log in anywhere; push unrelated files; change a lock |

All five phases are `solo`. Shared-file edits: `brain-ebay-pulse/index.ts`, `parcelProposal*.ts`, `brainPulseSensors.ts`, `parcelPlanner.js`, `pages/admin/parcelImports.html`. Mid-phase checkpoint allowed per `plans.mdc`.

---

## Phase 1 — Findings, schema, and cores

**Goal:** Promote the plan, record the read-only facts later phases need, and land the unapplied schema plus the two pure cores.

**Target files:** this README (Status + Phase 1 findings); `docs/plans/README.md`; `docs/plans/brain/README.md`; `docs/plans/roadmap.md`; new `supabase/migrations/20270261_brain_parcel_draft.sql`; new `scripts/supabase/brain-parcel-draft-selftest.sql`, `brain-parcel-draft-check.sql`, `brain-parcel-draft-rollback.sql`; new `supabase/functions/_shared/parcelDraftCore.ts`, `incomingParcelCore.ts`; new `scripts/brain/73-draft-merge-selftest.mjs`, `73-incoming-selftest.mjs`. Read: plan 13 / 31 READMEs, `docs/ops/brain-restock-parcel.md`, `supabase/migrations/20261115_parcel_plan_items.sql`, `20261225_brain_restock_cover.sql`, plan 31 migrations `20270218*`, `_shared/parcelProposalCore.ts`, `parcelProposal.ts`, `js/admin/parcelImports/utils/parcelPlanMath.js` (formula only), plan 31 `_shared/brainParcelEta.ts`.

**Do:**
1. Flip this README, the top index, the brain index, and the roadmap row to Active.
2. Re-check 2026-12-22 planning facts, then record `Phase 1 findings` in README. Facts: only the browser writes `parcel_plan_items` (`planned`/`ordered`/`removed`) via `js/admin/parcelImports/api/parcelPlannerApi.js` / `20261115_parcel_plan_items.sql`; 14 planned rows were cleared that day (AirTag holder + both coins → `ordered`, other 11 → `removed`); crew draft is a `brain_notifications` theme `restock` row from compute-only `buildRestockParcelProposal` in daily `mode:"store"` (`warn`, `empty_after_filters`, soft cap $17.18, 2 trial slots at $4.30, 1 Christmas slot at $2.15); `brain_restock_cover(45)` returned KK-0035 (0 on hand, 2 sold/90d) and KK-0046 (1 on hand, 2 sold/30d) with weight set and `last_unit_price_cny` null; price only via `parcel_import_item_mappings` → `parcel_import_items.unit_price_cny`; cover counted sellable stock only (`20261225_brain_restock_cover.sql`); `products` 78 active, 58 with `detail.1688.com` supplier_url, 70 with `unit_cost` (landed USD, not ¥), 255 active variants; plan 31 `brain_parcel_tracking` / `brain_parcel_receipts` had 0 rows and tracking keyed to `parcel_import_id` after Baestao export; Needs-data list sat on the Brain restock panel in uncommitted `parcelPlanner.js` + `parcelPlannerApi.js`; `js/admin/brain/activityChoiceKind.js` lines 40–44 linked `parcel_fillable` → `/pages/admin/parcel-planner.html` and `parcel_receive` → `/pages/admin/parcel-import.html` (neither page exists).
3. Read-only findings (SELECT via `node scripts/supabase/brain-exec-sql.mjs`, file greps): (a) every consumer of `brain_restock_cover`, `brain_restock_cash_cap`, and `parcel_plan_items` (SQL views incl. `v_brain_cashflow_30d`, Edge, JS); (b) `v_brain_sku_inbound` columns and whether it keys by `product_id`; (c) how `parcel_tracking_save` validates input and whether the page can call it for a linked import; (d) `approve_parcel_import_cpi` inputs / outputs and where actual landed per line can be read; (e) where the store run writes the restock bell row and where `parcel_draft` hooks in; (f) any existing tracking-API integration (default manual); (g) ETA history: order date vs `imported_at` / `approved_at` per approved import, and plan 31 door-day state; (h) frozen / backorder SKU source plans 65 / 72 use; (i) migration prefix `20270261` free.
4. Write `NOT APPLIED` `20270262_brain_parcel_draft.sql` (prefix `20270261` was taken; see findings): alter `parcel_plan_items` (README General columns; backfill `source = 'manual'`; checks on `source`, `line_kind`, `price_source`); tables `brain_incoming_parcels` (name, `ordered_at`, status `ordered`/`at_warehouse`/`shipped`/`delivered`/`received`/`cancelled`, `tracking_number`, `shipper`, `shipped_at`, `delivered_at`, `parcel_import_id` nullable unique, `eta_date`, `notes`, timestamps), `brain_product_quotes`, `brain_parcel_draft_config` (one row, README defaults, range checks); function `brain_restock_cover_v2(p_cover_days)` = v1 columns + `inbound_units` + `owner_quote_cny` / `owner_quote_at`; cover on sellable + inbound (`ordered` / open-incoming plan rows by `product_id` + `v_brain_sku_inbound`); DNL / frozen / backorder excluded. RLS per README; anon revoked.
5. Write rolled-back SQL selftest ending `RAISE EXCEPTION 'brain_parcel_draft_selftest_passed'` (ordered row lowers suggested qty; inbound import units count; newest quote wins; manual backfill; single config row), SELECT-only check, and rollback that drops only new objects / columns.
6. New pure `parcelDraftCore.ts` (no I/O, no `node:`, no `https://` imports): `resolveUnitPrice(candidate, cfg, now)` (README ladder; returns `price_source` or `needs_data` with reasons), `resolveWeight(...)`, `planDraftDiff(proposalLines, planRows, cfg, now)` → `{ inserts, updates, removes, needsData, notes }` (only `source = 'brain'`, `status = 'planned'`, `owner_edited = false` rows change; manual and owner-edited rows untouched; `dismissed_until` honored unless cover < half target; caps counted with Justin's planned rows; idempotent). Selftest `73-draft-merge-selftest.mjs`: empty plan → inserts; rerun → no-op; manual row untouched; owner-edited crew row untouched; stale crew row removed; dismissed product not re-added within 14 days and re-added when cover collapses; Justin's rows fill the cap → no inserts; each price branch incl. a quote older than 180 days → needs data; `unit_cost` never used.
7. New pure `incomingParcelCore.ts` (browser-importable: no Deno / `https://` / `node:` imports): `nextStatuses(status)`, `etaFor(parcel, history, doorDays, cfg)`, `provisionalLanded(lines, model)` (Parcel Planner math share by charged weight; same formula and fallbacks as `parcelPlanMath.js`, reimplemented), `estimateVsActual(lines, cpiLines)`, `matchImportToIncoming(importMappings, openParcels)`. Selftest `73-incoming-selftest.mjs`: legal / illegal transitions, ETA before and after shipping, default 7 warehouse days, shipping shares sum to the parcel estimate, delta per line, import match picks the parcel holding the same products.

**Do not:** apply SQL; deploy; edit code other than the new files; edit `brain_restock_cover` v1; edit `parcelProposal*.ts` or `parcelPlanMath.js`; write anything live.

**Exit:** Findings in README; four Status values Active; migration header `NOT APPLIED`; SQL selftest covers each new object; both Node selftests exit 0 (draft-merge under Node 24); cores have no I/O.

## Phase 2 — Draft writer

**Goal:** Apply the schema and make the daily store run able to write the crew draft, still with the flag off.

**Target files:** apply `20270261_brain_parcel_draft.sql`; `supabase/functions/_shared/parcelProposal.ts`; `supabase/functions/brain-ebay-pulse/index.ts` (new mode `parcel_draft`); new `scripts/brain/73-draft-writer-selftest.mjs`. Read: README Pillar 1, Phase 1 findings (a, e), phase 1 outputs.

**Do:**
1. Apply `20270261` via `node scripts/supabase/brain-exec-sql.mjs --file ...` (internal, standing permission); run the SQL selftest with `--expect-error brain_parcel_draft_selftest_passed` and the check file.
2. `parcelProposal.ts`: read `brain_restock_cover_v2` (fallback v1 + note if missing), use `resolveUnitPrice` / `resolveWeight`, carry Needs-data rows in `meta` and the bell payload (`needs_data[]`).
3. New mode `parcel_draft` on `brain-ebay-pulse` (`dry_run` default true; admin or `x-cron-secret`) that builds the proposal and applies `planDraftDiff` to `parcel_plan_items` only when `auto_draft_enabled` and `acts_enabled` are true and not dry. The `store` run calls the same path after the restock sensor. Bell title / detail reflect lines added and products needing a price ("Crew added 3 lines to the next parcel", or "2 products need a ¥ price"). No new theme.
4. `73-draft-writer-selftest.mjs` (source checks: no write when flag off or dry; never updates `source = 'manual'`; no `node:` import).
5. Dry-run `parcel_draft` on the live DB (no write) and note the diff summary under this phase row.

**Do not:** deploy; turn a flag on; write plan rows for real.

**Exit:** Migration applied; selftests exit 0; live dry run lists the diff with zero writes.

## Phase 3 — Plan Next Parcel + Incoming UI

**Goal:** Justin sees crew rows in Plan Next Parcel, can fill missing ¥ prices, mark a parcel ordered, and track it on Incoming.

**Target files:** back up then edit `js/admin/parcelImports/ui/parcelPlanner.js`, `api/parcelPlannerApi.js`; `js/admin/brain/activityChoiceKind.js`; `pages/admin/parcelImports.html`; `js/admin/parcelImports/ui/tabs.js`, `deepLink.js`; new `js/admin/parcelImports/ui/incomingParcels.js`, `api/incomingParcelsApi.js`. Read: README Pillars 1 and 2, Phase 1 findings (c, d, g), `pages/admin/parcel-receive.html` script, phase 1 incoming core.

**Do:**
1. Back up `parcelPlanner.js` and `parcelPlannerApi.js` first (uncommitted 2026-12-22 Needs-data edits; keep that behavior).
2. Plan table: **Crew** badge and reason (cover days, sold 30 d / 90 d) on `source = 'brain'` rows; price / weight source chips. Editing a crew row sets `owner_edited = true`; removing it sets `removed` + `dismissed_until` (config snooze).
3. **Needs data** list above the table (from `needs_data` / cover v2) with the supplier link (opened by Justin, never fetched) and a **¥ quote** box (unit ¥, optional seller freight ¥, optional weight g) that inserts `brain_product_quotes`, plus a **Refresh draft** button (calls `parcel_draft`, not dry, only when `auto_draft_enabled`).
4. **Mark ordered** asks for a parcel name (default "Parcel YYYY-MM-DD"), creates or picks a `brain_incoming_parcels` row, sets `status = 'ordered'` + `incoming_parcel_id` + `ordered_at` + `provisional_landed_usd`.
5. Remove the separate Brain restock panel.
6. `activityChoiceKind.js`: `parcel_fillable` → `/pages/admin/parcelImports.html#parcelPlanner`; `parcel_receive` → `/pages/admin/parcel-receive.html?parcel_import_id=<id>`.
7. `parcelImports.html`: Work Area tab **Incoming** (`parcelTabIncoming`, `#parcelIncoming`) after Plan Next Parcel; wire into `tabs.js` / `deepLink.js`. Cards per open parcel: status select, tracking number + shipper, shipped / delivered dates, ETA from `incomingParcelCore`, lines with provisional $/unit and margin, estimate vs actual after CPI approve. Link / unlink a parcel import (suggested by `matchImportToIncoming`; Justin confirms). Mirror tracking to plan 31 via `parcel_tracking_save` once linked. **Receive checklist** button. Received and cancelled parcels collapse into history.
8. `node --check` on changed and new files.

**Do not:** deploy functions; change caps; receive stock; write `products.unit_cost`.

**Exit:** Signed-in Plan Next Parcel shows crew rows (fixture or dry data); a fixture quote saves and reads back; Mark ordered creates an incoming parcel on a fixture row; Incoming tab renders with a fixture parcel; `node --check` passes; phase 1 incoming selftest still exits 0; fixtures cleaned up.

## Phase 4 — Selftests + live-DB dry run

**Goal:** Prove the draft, cover, quotes, and Incoming math against the live DB without writing.

**Target files:** new `EVIDENCE.md` in this folder. Run `scripts/brain/73-*`, the plan 13 / 31 / 37 suites that import changed files, and `scripts/supabase/brain-parcel-draft-selftest.sql`.

**Do:** Run every suite above. Dry-run `parcel_draft` on the live DB. Write `EVIDENCE.md`: today's cover v2 rows (with inbound), the diff the crew would apply to the current plan (inserts / updates / removes; manual rows untouched), the Needs-data list, the provisional landed cost of the 3 rows ordered 2026-12-22, and a check that no DNL / frozen / backorder product appears.

**Do not:** deploy; turn flags on; write plan rows.

**Exit:** `EVIDENCE.md` has those tables; all suites exit 0; zero writes.

## Phase 5 — GATED deploy, crew draft on, docs, close

**Goal:** After the recorded owner go, turn the crew draft on, prove the first live draft, document, and close.

**Target files:** deploy `brain-ebay-pulse`; `brain_parcel_draft_config`; `parcel_plan_items` / `brain_incoming_parcels` for the 3 rows ordered 2026-12-22; `EVIDENCE.md`; `docs/ops/brain-restock-parcel.md`; new `docs/ops/parcel-incoming.md`; short amendment notes in plan 13 and 31 READMEs; this README; `docs/plans/README.md`; `docs/plans/brain/README.md`; `docs/plans/roadmap.md`.

**Do:** Justin's go for the crew to write Plan Next Parcel was given 2026-12-22; do not re-ask for that. This phase still runs only in its own chat.
1. Deploy: `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`; verify ACTIVE and unauth 401.
2. Create the incoming parcel for the 3 rows ordered 2026-12-22. Ask Justin for the name and any tracking number (default "Parcel 2026-12-10", no tracking).
3. Set `brain_parcel_draft_config.auto_draft_enabled = true`. Run `parcel_draft` once for real; read back plan rows; confirm manual and ordered rows untouched.
4. Confirm the bell opens Plan Next Parcel. Record everything in `EVIDENCE.md`.
5. Scoped push of this plan's files to `main` (temp worktree off `origin/main`, no force).
6. Update `docs/ops/brain-restock-parcel.md` (crew rows, ownership, price ladder, owner quotes, inbound cover, Needs data, panel removed). New `docs/ops/parcel-incoming.md` (Incoming tab, statuses, ETA, provisional cost, import link, how to turn the crew draft off). Short amendment notes in plan 13 and 31 READMEs. Set this README, both indexes, and the roadmap to `Done (date)`.

**Do not:** call 1688 / Apify; order or log in anywhere; push unrelated files; force push; change a lock; reopen other plans.

**Exit:** Live rows recorded; flag on; push done; docs exist; four Status values Done.
