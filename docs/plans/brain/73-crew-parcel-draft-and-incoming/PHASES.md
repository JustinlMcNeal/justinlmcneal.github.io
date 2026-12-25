# KK Brain crew parcel draft and incoming — phases

**Drafted 2026-12-22; revised the same day with Justin's decisions (1688 off, go-ahead for crew writes).** One phase per job. Auto-chain off. Gated phase **9** (owner go for crew writes already recorded). No new Edge function (new mode `parcel_draft` on `brain-ebay-pulse`). SQL through `brain-exec-sql`; no `supabase db push`. No supplier order, payment, login, 1688 / Apify call, stock change or `products.unit_cost` write in any phase.

Locked (see README): crew rows live in `parcel_plan_items` (`source = 'brain'`) and the crew only touches its own untouched planned rows; cover counts units on the way; ¥ price ladder parcel history → Justin's saved quote → Needs data (with a quote box); Incoming tab with tracking, ETA and provisional landed cost, mirrored into plan 31 tracking once an import is linked; migration `20270261`. 1688 work is Deferred.

| Parallel | Meaning |
|---|---|
| `P` | Prep / locks (docs, read-only) |
| `A` | Pure rules, schema, scripts (new files only) |
| `D` | Docs / close |
| `solo` | Shared pulse / planner / page files, live work |

Suggested waves: after phase 1, phases **2 + 3 + 4** in three chats; then **5**; then **6 + 7** together; then 8, 9, 10.

---

## Wave P — Prep

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Not started | Owner promote | solo | Flip this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, `roadmap.md` to Active. Read-only (SELECT via `brain-exec-sql`, file greps): (a) every consumer of `brain_restock_cover` / `brain_restock_cash_cap` / `parcel_plan_items` (SQL views like `v_brain_cashflow_30d`, Edge, JS) so the new cover version and new columns break nothing; (b) plan 31 `v_brain_sku_inbound` columns and whether it keys by `product_id`; (c) how `parcel_tracking_save` validates input and whether the page can call it for a linked import; (d) `approve_parcel_import_cpi` inputs / outputs (where actual landed per line can be read for the estimate-vs-actual delta); (e) the restock sensor / store path that writes the bell row and where `parcel_draft` hooks in; (f) any existing tracking-API integration (default manual); (g) history for ETA: per approved import, any order date vs `imported_at` / `approved_at` (warehouse days), and plan 31 door-day state; (h) frozen / backorder SKU source the crew must exclude (same lists plan 65 / 72 use); (i) migration prefix `20270261` free. Record `Phase 1 findings` in README. | Findings in README; indexes Active | Apply SQL; deploy; edit code |

---

## Wave A — Build (new files)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 2 | Migration + SQL selftest | Not started | 1 | A | `NOT APPLIED` `supabase/migrations/20270261_brain_parcel_draft.sql`: alter `parcel_plan_items` (README General columns; backfill `source = 'manual'`; checks on `source`, `line_kind`, `price_source`); tables `brain_incoming_parcels` (name, `ordered_at`, status `ordered`/`at_warehouse`/`shipped`/`delivered`/`received`/`cancelled`, `tracking_number`, `shipper`, `shipped_at`, `delivered_at`, `parcel_import_id` nullable unique, `eta_date`, `notes`, timestamps), `brain_product_quotes`, `brain_parcel_draft_config` (one row, README defaults, range checks); function `brain_restock_cover_v2(p_cover_days)` = v1 columns + `inbound_units` + `owner_quote_cny` / `owner_quote_at`; cover on (sellable + inbound); DNL / frozen / backorder excluded. RLS per README. Rolled-back SQL selftest ending `RAISE EXCEPTION 'brain_parcel_draft_selftest_passed'` (ordered row lowers suggested qty; inbound import units count; newest quote wins; manual backfill; single config row) + SELECT-only check + rollback file. | Files exist; header `NOT APPLIED`; selftest covers each new object | Apply SQL; edit `brain_restock_cover` v1 |
| 3 | Draft merge core | Not started | 1 | A | New pure `supabase/functions/_shared/parcelDraftCore.ts`: `resolveUnitPrice(candidate, cfg, now)` (README ladder; returns `price_source` or `needs_data` with reasons), `resolveWeight(...)`, `planDraftDiff(proposalLines, planRows, cfg, now)` → `{ inserts, updates, removes, needsData, notes }` (only `source = 'brain'`, `status = 'planned'`, `owner_edited = false` rows change; manual and owner-edited rows untouched; `dismissed_until` honored unless cover < half target; caps counted with Justin's planned rows; idempotent). Selftest `scripts/brain/73-draft-merge-selftest.mjs`: empty plan → inserts; rerun → no-op; manual row untouched; owner-edited crew row untouched; stale crew row removed; dismissed product not re-added within 14 days and re-added when cover collapses; Justin's rows fill the cap → no inserts; each price branch incl. a quote older than 180 days → needs data; `unit_cost` never used. | Selftest exits 0; no I/O | Edit `parcelProposal*.ts`; write anything |
| 4 | Incoming core | Not started | 1 | A | New pure `supabase/functions/_shared/incomingParcelCore.ts` (browser-importable: no Deno / `https://` / `node:` imports): `nextStatuses(status)`, `etaFor(parcel, history, doorDays, cfg)`, `provisionalLanded(lines, model)` (Parcel Planner math share by charged weight; same formula and fallbacks as `parcelPlanMath.js`, reimplemented), `estimateVsActual(lines, cpiLines)`, `matchImportToIncoming(importMappings, openParcels)`. Selftest `scripts/brain/73-incoming-selftest.mjs`: legal / illegal transitions, ETA before and after shipping, default 7 warehouse days, shipping shares sum to the parcel estimate, delta per line, import match picks the parcel holding the same products. | Selftest exits 0; no I/O | Edit `parcelPlanMath.js`; write anything |

---

## Wave B — Wire (shared files, solo)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 5 | Draft writer | Not started | 2, 3 | solo | Apply the phase 2 migration (internal, standing permission) and run its selftest + check. `parcelProposal.ts`: read `brain_restock_cover_v2` (fallback v1 + note if missing), use `resolveUnitPrice` / `resolveWeight`, carry Needs-data rows in `meta` and the bell payload (`needs_data[]`). New mode `parcel_draft` on `brain-ebay-pulse` (`dry_run` default true; admin or cron secret) that builds the proposal and applies `planDraftDiff` to `parcel_plan_items` only when `auto_draft_enabled` and `acts_enabled` are true and not dry; the `store` run calls the same path after the restock sensor. Bell title / detail reflect lines added and products needing a price. Selftest `scripts/brain/73-draft-writer-selftest.mjs` (source checks: no write when flag off or dry; never updates `source = 'manual'`; no `node:` import). Dry-run `parcel_draft` on the live DB and note the diff. | Migration applied; selftests exit 0; live dry run lists the diff with zero writes | Deploy; turn a flag on |

---

## Wave C — UI

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 6 | Plan Next Parcel with crew rows | Not started | 5 | solo (pair with 7) | Back up `parcelPlanner.js` / `parcelPlannerApi.js` first (uncommitted 2026-12-22 edits). In the plan table: a **Crew** badge and reason (cover days, sold 30 d / 90 d) on `source = 'brain'` rows; price / weight source chips. Editing a crew row sets `owner_edited = true`; removing it sets `removed` + `dismissed_until`. **Needs data** list above the table (from `needs_data` / cover v2) with the supplier link and a **¥ quote** box that inserts `brain_product_quotes`, plus a **Refresh draft** button (calls `parcel_draft`, not dry, only when `auto_draft_enabled`). **Mark ordered** asks for a parcel name and creates / picks a `brain_incoming_parcels` row and sets `provisional_landed_usd`. Remove the separate Brain restock panel. Fix `js/admin/brain/activityChoiceKind.js`: `parcel_fillable` → `/pages/admin/parcelImports.html#parcelPlanner`, `parcel_receive` → `/pages/admin/parcel-receive.html?parcel_import_id=…`. `node --check` on changed files. | Page loads signed-in with crew rows (fixture or dry data); a fixture quote saves and is read back; checks pass; fixtures cleaned up | Deploy functions; change caps; edit `parcelImports.html` |
| 7 | Incoming tab | Not started | 2, 4 | solo (pair with 6) | `pages/admin/parcelImports.html`: new Work Area tab **Incoming** (`parcelTabIncoming`, `#parcelIncoming`); wire into `tabs.js` / `deepLink.js`. New `js/admin/parcelImports/ui/incomingParcels.js` + `api/incomingParcelsApi.js`: cards per open parcel (status select, tracking number + shipper, shipped / delivered dates, ETA from `incomingParcelCore`, lines with provisional $/unit and margin, estimate vs actual after CPI approve), link / unlink a parcel import (suggested by `matchImportToIncoming`; Justin confirms), mirror tracking to plan 31 via `parcel_tracking_save` once linked, **Receive checklist** button. Received and cancelled parcels collapse into history. | Tab renders with a fixture parcel; `node --check` passes; phase 4 selftest still exits 0 | Receive stock; write `products.unit_cost`; edit `parcelPlanner.js` |

---

## Wave D — Prove and ship

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 8 | Selftests + live-DB dry run | Not started | 5, 6, 7 | solo | Run every `73-*` suite, the plan 13 / 31 / 37 suites that import changed files, and the SQL selftest. Dry-run `parcel_draft` on the live DB. Write `EVIDENCE.md`: today's cover v2 rows (with inbound), the diff the crew would apply to the current plan (inserts / updates / removes; manual rows untouched), the Needs-data list, the provisional landed cost of the 3 rows ordered 2026-12-22, and a check that no DNL / frozen / backorder product appears. | `EVIDENCE.md` tables; all suites exit 0; zero writes | Deploy; turn flags on |
| 9 | **GATED** Deploy + crew draft on + push | Not started | 8 | solo | Owner go for crew writes recorded 2026-12-22 (README); do not re-ask for that. Deploy `brain-ebay-pulse` (`--no-verify-jwt`), verify ACTIVE and unauth 401. (a) Create the incoming parcel for the 3 rows ordered 2026-12-22 (ask Justin for the name and any tracking number; default "Parcel 2026-12-10", no tracking). (b) Set `auto_draft_enabled = true`; run `parcel_draft` once for real; read back plan rows; confirm manual and ordered rows untouched. (c) Confirm the bell opens Plan Next Parcel. Record in `EVIDENCE.md`. Scoped push of this plan's files to `main` (temp worktree off `origin/main`, no force). | Live rows recorded; flag on; push done | Call 1688 / Apify; order or log in anywhere; push unrelated files |
| 10 | Docs + close | Not started | 9 | D | Update `docs/ops/brain-restock-parcel.md` (crew rows, ownership, price ladder, owner quotes, inbound cover, Needs data, panel removed). New `docs/ops/parcel-incoming.md` (Incoming tab, statuses, ETA, provisional cost, import link, how to turn the crew draft off). Short amendment notes in plan 13 and 31 READMEs. Set this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, `roadmap.md` to `Done (date)`. | Docs exist; four Status values Done | Change a lock; reopen other plans |
