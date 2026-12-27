# Plan 73 evidence (phase 4 — incomplete)

Live DB dry run was **not** executed. This environment has no `SUPABASE_DB_PASSWORD`, `SUPABASE_DB_URL`, `.env`, or `.env.local`. `brain-exec-sql` cannot connect. No migration apply, no SQL selftest, no live `parcel_draft` dry run, no fixture quote / Mark ordered / Incoming card on a signed-in page.

## Cover v2 rows (with inbound)

Not collected. Live SELECT blocked.

## Crew diff against the current plan

Not collected. `parcel_draft` was not invoked. Zero live writes from this run.

## Needs-data list

Not collected from the live DB. The 2026-12-22 Needs-data list is on main in `parcelPlanner.js` and is kept, now above the plan table with a ¥ quote box.

## Provisional landed cost of the 3 rows ordered 2026-12-22

Not collected. Those rows were not read.

## Do-not-list / frozen / backorder check

Code excludes `ebay_do_not_list`, `site_only_backorder`, and frozen codes `KK-0025`, `KK-0034`, `KK-0034B`, `KK-0054`, `KK-0067`, `KK-0069`, `KK-0067-0069B`, `KK-0067B` in `brain_restock_cover_v2`. Live confirmation was not run.

## Offline suites (this run)

| Suite | Result |
|---|---|
| `node scripts/brain/73-draft-merge-selftest.mjs` (Node 24) | 14 passed, 0 failed |
| `node scripts/brain/73-incoming-selftest.mjs` | 9 passed, 0 failed |
| `node scripts/brain/73-draft-writer-selftest.mjs` | 10 passed, 0 failed |
| `node scripts/brain/brain-restock-selftest.mjs` | 25 passed, 0 failed |
| `node scripts/brain/31-parcel-automation-selftest.mjs` | 59 passed, 0 failed |
| `node scripts/brain/37-cashflow-forecast-p2-selftest.mjs` | 40 passed, 0 failed |
| `node --check` on changed admin JS | pass |

Phase 5 remains Not started. `auto_draft_enabled` stays false in the unapplied migration.
