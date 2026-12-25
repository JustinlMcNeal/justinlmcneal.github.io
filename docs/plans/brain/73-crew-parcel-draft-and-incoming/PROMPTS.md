# KK Brain crew parcel draft and incoming — prompts

One block → one **fresh** implementation chat. Up to three only when PHASES Parallel allows. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Every chat: read `docs/plans/brain/73-crew-parcel-draft-and-incoming/README.md` (Owner decisions and locks) first and `docs/plans/brain/01-foundation/DO-NOT-LIST.md`. Do not reopen Locked decisions. Never call 1688 or Apify, place or pay for an order, log into 1688 or Baestao, change stock, or write `products.unit_cost`. Never print secrets. Back up any uncommitted file before editing it. Mark the phase Done in PHASES only when Exit is true, then stop.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 1. SOLO chat.

Read: README + PHASES (phase 1) + DO-NOT-LIST.md + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md + plan 13 / 31 READMEs + docs/ops/brain-restock-parcel.md.

Do: Flip this README, the top index, the brain index and the roadmap row to Active.
Read-only findings (SELECT via node scripts/supabase/brain-exec-sql.mjs, file greps):
  a) Every consumer of brain_restock_cover, brain_restock_cash_cap and parcel_plan_items (SQL views incl. v_brain_cashflow_30d, Edge, JS).
  b) v_brain_sku_inbound columns; keyed by product_id?
  c) parcel_tracking_save input validation; can the page call it for a linked import?
  d) approve_parcel_import_cpi inputs / outputs; where actual landed per line can be read.
  e) Where the store run writes the restock bell row and where parcel_draft hooks in.
  f) Any existing tracking-API integration (default manual).
  g) ETA history: order vs imported_at / approved_at per approved import; plan 31 door-day state.
  h) The frozen / backorder SKU source plans 65 / 72 use.
  i) Migration prefix 20270261 free.
Record "Phase 1 findings" in README.

Exit when: findings in README and indexes Active.
Do not: apply SQL; deploy; edit code.
Stop.
```

---

## Phase 2 — Migration + SQL selftest (A)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 2. May run beside phases 3 and 4 (new files only).

Read: README Pillars 1, 2 + General + Phase 1 findings (a, b, h, i) + supabase/migrations/20261115_parcel_plan_items.sql + 20261225_brain_restock_cover.sql + plan 31 migrations 20270218*.

Do: Write NOT APPLIED supabase/migrations/20270261_brain_parcel_draft.sql:
  - alter parcel_plan_items: source (manual|brain, default manual, backfill), owner_edited, dismissed_until, line_kind, price_source, weight_source, brain_reason jsonb, incoming_parcel_id, ordered_at, provisional_landed_usd, actual_landed_usd; checks.
  - brain_incoming_parcels, brain_product_quotes, brain_parcel_draft_config (one row, README defaults, range checks).
  - brain_restock_cover_v2(p_cover_days): v1 columns + inbound_units + owner_quote_cny / owner_quote_at; cover on sellable + inbound (ordered / open-incoming plan rows by product_id + v_brain_sku_inbound); DNL / frozen / backorder excluded.
  - RLS per README; anon revoked.
Write scripts/supabase/brain-parcel-draft-selftest.sql (rolled back, ends RAISE EXCEPTION 'brain_parcel_draft_selftest_passed'), brain-parcel-draft-check.sql (SELECT only), brain-parcel-draft-rollback.sql (drops only new objects / columns).

Exit when: files exist; header NOT APPLIED; selftest covers each new object (ordered row lowers suggested qty, inbound import units count, newest quote wins, manual backfill, single config row).
Do not: apply SQL; edit brain_restock_cover v1.
Stop.
```

---

## Phase 3 — Draft merge core (A)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 3. May run beside phases 2 and 4.

Read: README Pillar 1 + supabase/functions/_shared/parcelProposalCore.ts (types, caps) + parcelProposal.ts (lines shape).

Do: New pure supabase/functions/_shared/parcelDraftCore.ts (no I/O, no node:, no https imports): resolveUnitPrice, resolveWeight (README ladders; never products.unit_cost), planDraftDiff(proposalLines, planRows, cfg, now) → { inserts, updates, removes, needsData, notes }.
New scripts/brain/73-draft-merge-selftest.mjs covering every case in PHASES phase 3.

Exit when: selftest exits 0 under Node 24.
Do not: edit parcelProposal*.ts; write anything.
Stop.
```

---

## Phase 4 — Incoming core (A)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 4. May run beside phases 2 and 3.

Read: README Pillar 2 + js/admin/parcelImports/utils/parcelPlanMath.js (formula only) + plan 31 _shared/brainParcelEta.ts.

Do: New pure supabase/functions/_shared/incomingParcelCore.ts (browser-importable: no Deno, no https, no node: imports): nextStatuses, etaFor, provisionalLanded, estimateVsActual, matchImportToIncoming.
New scripts/brain/73-incoming-selftest.mjs covering every case in PHASES phase 4.

Exit when: selftest exits 0.
Do not: edit parcelPlanMath.js; write anything.
Stop.
```

---

## Phase 5 — Draft writer (solo)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 5. SOLO chat (edits brain-ebay-pulse and parcelProposal.ts).

Read: README Pillar 1 + Phase 1 findings (a, e) + phases 2 and 3 outputs.

Do:
  1. Apply 20270261 via node scripts/supabase/brain-exec-sql.mjs --file ...; run the SQL selftest with --expect-error brain_parcel_draft_selftest_passed and the check file.
  2. parcelProposal.ts: read brain_restock_cover_v2 (fallback v1 + note), use resolveUnitPrice / resolveWeight, put needs_data[] in meta and the bell payload.
  3. New brain-ebay-pulse mode parcel_draft (dry_run default true; admin or x-cron-secret): build the proposal, planDraftDiff against parcel_plan_items, write only when auto_draft_enabled AND acts_enabled are true and not dry. The store run calls the same path after the restock sensor. Bell title / detail reflect lines added and products needing a price.
  4. scripts/brain/73-draft-writer-selftest.mjs (source checks: no write when flag off / dry; never updates source = 'manual'; no node: import).
  5. Dry-run parcel_draft against the live DB (no write) and note the diff summary under the phase 5 row.

Exit when: migration applied; selftests exit 0; live dry run lists the diff with zero writes.
Do not: deploy; turn on a flag.
Stop.
```

---

## Phase 6 — Plan Next Parcel with crew rows (solo, pair with 7)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 6. May run beside phase 7 only.

Read: README Pillars 1 and 2 (Mark ordered) + js/admin/parcelImports/ui/parcelPlanner.js + api/parcelPlannerApi.js + js/admin/brain/activityChoiceKind.js.

Do: Back up parcelPlanner.js and parcelPlannerApi.js first (they carry uncommitted 2026-12-22 edits; keep the Needs-data behavior).
  - Crew badge + reason on source = 'brain' rows; price / weight source chips.
  - Editing a crew row sets owner_edited = true; removing sets removed + dismissed_until (config snooze).
  - Needs data list above the table (bell payload needs_data / cover v2): supplier link (opened by Justin), ¥ quote box (unit ¥, optional seller freight ¥, optional weight g) that inserts brain_product_quotes, and a Refresh draft button (calls parcel_draft, not dry, only when auto_draft_enabled).
  - Mark ordered: ask for a parcel name, create or pick a brain_incoming_parcels row, set status ordered + incoming_parcel_id + ordered_at + provisional_landed_usd.
  - Remove the separate Brain restock panel.
  - activityChoiceKind.js: parcel_fillable → /pages/admin/parcelImports.html#parcelPlanner; parcel_receive → /pages/admin/parcel-receive.html?parcel_import_id=<id>.
  - node --check on changed files.

Exit when: signed-in page shows crew rows (fixture or dry data); a fixture quote saves and reads back; Mark ordered creates an incoming parcel on a fixture row; fixtures cleaned up; checks pass.
Do not: deploy functions; change caps; edit parcelImports.html.
Stop.
```

---

## Phase 7 — Incoming tab (solo, pair with 6)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 7. May run beside phase 6 only.

Read: README Pillar 2 + Phase 1 findings (c, d, g) + pages/admin/parcelImports.html (Work Area tabs) + js/admin/parcelImports/ui/tabs.js + deepLink.js + pages/admin/parcel-receive.html script + phase 4 core.

Do:
  - parcelImports.html: Work Area tab "Incoming" (id parcelTabIncoming, panel #parcelIncoming) after Plan Next Parcel; wire into tabs.js / deepLink.js.
  - New js/admin/parcelImports/ui/incomingParcels.js + api/incomingParcelsApi.js: cards per open parcel (status select, tracking + shipper, shipped / delivered dates, ETA from incomingParcelCore, lines with provisional $/unit and margin, estimate vs actual after CPI approve), link / unlink a parcel import (suggested by matchImportToIncoming; Justin confirms), mirror tracking to plan 31 via parcel_tracking_save once linked, Receive checklist button. Received / cancelled parcels collapse into history.
  - node --check on new files.

Exit when: tab renders with a fixture parcel; checks pass; phase 4 selftest still exits 0.
Do not: receive stock; write products.unit_cost; edit parcelPlanner.js.
Stop.
```

---

## Phase 8 — Selftests + live-DB dry run (solo)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 8. SOLO chat.

Read: README + PHASES + phase notes.

Do: Run every scripts/brain/73-* suite, the plan 13 / 31 / 37 suites that import changed files, and the SQL selftest. Dry-run parcel_draft on the live DB.
Write EVIDENCE.md: cover v2 rows (with inbound), the diff the crew would apply (inserts / updates / removes; manual rows untouched), the Needs-data list, provisional landed cost of the 3 rows ordered 2026-12-22, and a check that no DNL / frozen / backorder product appears.

Exit when: EVIDENCE.md has the tables; all suites exit 0; zero writes.
Do not: deploy; turn flags on.
Stop.
```

---

## Phase 9 — GATED deploy + crew draft on + push (solo)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 9. SOLO chat.

Read: README Owner decisions + EVIDENCE.md.

Do: Justin's go for the crew to write Plan Next Parcel was given 2026-12-22; do not re-ask for that.
  1. Deploy: supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt; verify ACTIVE and unauth 401.
  2. Create the incoming parcel for the 3 rows ordered 2026-12-22. Ask Justin for the name and any tracking number (default "Parcel 2026-12-10", no tracking).
  3. Set brain_parcel_draft_config.auto_draft_enabled = true. Run parcel_draft once for real; read back plan rows; confirm manual and ordered rows untouched.
  4. Confirm the bell opens Plan Next Parcel.
  Record everything in EVIDENCE.md. Scoped push of this plan's files to main from a temp worktree off origin/main, no force.

Exit when: live rows recorded; flag on; push done.
Do not: call 1688 / Apify; order or log in anywhere; push unrelated files; force push.
Stop.
```

---

## Phase 10 — Docs + close (D)

```text
Do KK brain/crew-parcel-draft-and-incoming phase 10.

Read: README + EVIDENCE.md + docs/ops/brain-restock-parcel.md.

Do: Update docs/ops/brain-restock-parcel.md (crew rows, ownership, price ladder, owner quotes, inbound cover, Needs data, panel removed). New docs/ops/parcel-incoming.md (Incoming tab, statuses, ETA, provisional cost, import link, how to turn the crew draft off). Short amendment notes in plan 13 and 31 READMEs. Set this README, docs/plans/README.md, docs/plans/brain/README.md and roadmap.md to Done (date).

Exit when: docs exist; four Status values Done.
Do not: change a lock; reopen other plans.
Stop.
```
