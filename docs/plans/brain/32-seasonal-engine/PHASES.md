# KK Brain seasonal engine — phases

**One phase per job.** Auto-chain is off until this plan is promoted. Gated phases 13 and 14 are run by Auto with Justin's go. Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `X` | Docs / runbook |
| `solo` | Shared files, live steps, close |

Workers write docs, code, and SQL files only. They never apply, deploy, or call a marketplace.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings (solo) | Not started | - | solo | Mark this plan Active only if plans 13, 14, and 15 are Done. Search migrations for a season column. Confirm the five beanie codes are only a plan 13 shrug list. Note whether parcelProposal.ts, brain.html, and a score module exist. Write Phase 1 findings. Count `[functions.*]`. On promote set Auto-chain on and leave Auto-run-gated unchanged. | Findings say whether a season column exists and name the score file or its absence; indexes Active; phase 1 Done | Add a table; call eBay; invent Easter's date |
| 2 | Season calendar defaults | Not started | 1 | P | Write SEASONS.md with the locked windows: winter_beanie, christmas, valentines, july4, halloween, and inactive easter, mothers_day, back_to_school. Lead 35. Share 25. State in_window, in_lead, and the 14-day post_season. | The file matches the README seed table; phase 2 Done | Apply SQL; change a live listing |
| 3 | Season tables and seed | Not started | 2 | D | Add one migration: brain_seasons (slug, name, event_on, lead_days default 35, window_start, window_end, themed_share_pct check 25 to 50, active) and brain_sku_season_tags (product_id, season_slug, source). RLS from 20261117_brain_act_log.sql. Seed the fixed rows. Insert beanie tags by joining products.code and skip missing codes. Leave the three moving seasons inactive. | File exists; share check is 25 to 50; inactive rows have null event_on; phase 3 Done | Apply it; drop an existing column; hard-fail on a missing SKU |
| 4 | Open-season views | Not started | 3 | D | Add v_brain_season_open (in_window, in_lead, post_season, themed_share_pct) and v_brain_sku_in_season. Revoke anon/public. Grant authenticated SELECT. | File exists; both views are granted to authenticated only; phase 4 Done | Apply it; edit parcelProposal.ts |
| 5 | Season math module | Not started | 2 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainSeason.ts. Pure: clamp share to 25-50, in_window, in_lead (lead_days before window_start), post_season for 14 days. No network. | File exists; node scripts/brain/32-seasonal-engine-p5-selftest.mjs exits 0; phase 5 Done | Call eBay; edit brain-ebay-pulse |
| 6 | Proposal module | Not started | 5 | F | Pure module or source-scan self-test (no Deno, no node: import). Add supabase/functions/_shared/brainSeasonProposals.ts. Build bell payloads for season_parcel, season_tilt (title and bundle text for plans 14 and 15), ad posture text for plan 16, and season_stop (fire-sale note for plan 17, stop-restock note for plan 13). Refuse brand, medical, or off-platform phrases. If a plan 27 helper file exists, call it. Do not call act functions. | File exists; node scripts/brain/32-seasonal-engine-p6-selftest.mjs exits 0; phase 6 Done | Call ebay-manage-listing or ebay-manage-ads; create a promotion |
| 7 | Module fixtures | Not started | 5, 6 | F | Pure module or source-scan self-test (no Deno, no node: import). Node self-test (no Deno): share 10 clamps to 25 and 80 clamps to 50; 2026-12-06 is in the christmas and winter_beanie windows from the seed; a medical phrase is refused; post_season is 14 days. | node scripts/brain/32-seasonal-engine-p7-selftest.mjs exits 0; phase 7 Done | Call eBay; deploy |
| 8 | Pulse scan and calendar mode | Not started | 5, 6 | solo | Pure module or source-scan self-test (no Deno, no node: import). Add modes season_scan and season_upsert on brain-ebay-pulse. Scan is light and inserts one bell per open window per day plus tilt and stop payloads. Upsert is admin-only, updates one season row, and writes a decision lever season_calendar. Fail the upsert if the decision write fails. No marketplace call. | node scripts/brain/32-seasonal-engine-p8-selftest.mjs exits 0; both modes exist; phase 8 Done | Deploy; grant authenticated UPDATE; call eBay |
| 9 | Parcel themed-share hook | Not started | 4, 8 | solo | Pure module or source-scan self-test (no Deno, no node: import). In parcelProposal.ts only, when v_brain_season_open has an in_lead or in_window row, use that row's themed_share_pct and brain_sku_season_tags. If the view errors, keep the existing 25% and beanie fallback. If the file is missing, stop Blocked on plan 13. | The file reads the view and still has the fallback; node scripts/brain/32-seasonal-engine-p9-selftest.mjs exits 0; phase 9 Done | Deploy; place an order; remove the fallback |
| 10 | Score and revive contract | Not started | 4 | solo | Write SEASON-SCORE.md: a SKU in v_brain_sku_in_season uses 90-day velocity and is not called dead on a quiet 30 days. If a score module from plan 06 exists, add a read of that view without a second score number. If brainRevive.ts exists, do not change its 90-day start rule; name it in the doc. | The doc exists; any code edit only reads the view; phase 10 Done | Add a profit formula; end a listing |
| 11 | Phone calendar editor | Not started | 3, 8 | U | Add pages/admin/seasons.html and js/admin/brainSeasons.js. List seasons, edit event_on, window dates, and themed share, Save calls season_upsert. Large Save. Stack the form on a narrow screen. If brain.html exists, mount the same script. | node --check passes; Save posts season_upsert; phase 11 Done | Push to main; update the table from the browser; edit adminNav.js |
| 12 | Bell deep link | Not started | 11 | solo | In adminNav.js only, themes season_parcel, season_tilt, and season_stop link to /pages/admin/seasons.html. Do not change stock_sync. | The three themes exist and stock_sync is unchanged; phase 12 Done | Push to main; call an act function |
| 13 | Apply, deploy, and push (gated) | Not started | 7, 9, 10, 11, 12 | solo | Auto, owner go: confirm no new function, apply both migrations, deploy brain-ebay-pulse, push only the seasons page, its script, the parcelProposal.ts hook, and the adminNav theme links. Record 401 and an unchanged function count. | Applied; deployed; pushed; count unchanged; phase 13 Done | Revise a listing; change an ad; insert a promotion |
| 14 | Live calendar evidence (gated) | Not started | 13 | solo | Auto, owner go: query v_brain_season_open and record which slugs are in_window on that date. From the phone page, save one harmless edit (a note field or the same share 25) through season_upsert and record the decision id. Insert one season_tilt bell for an open window. Write EVIDENCE.md. Do not apply a title, ad, or bundle. | Evidence lists open slugs, one decision id, and one bell id; phase 14 Done | Call ebay-manage-listing or ebay-manage-ads; order a parcel |
| 15 | Ops runbook | Not started | 14 | X | Write RUNBOOK.md: edit a season on the phone, what 25-50% means, proposals vs acts, post-season stop, moving holidays stay inactive. Link EVIDENCE.md and SEASON-SCORE.md. | Runbook exists and links the evidence; phase 15 Done | Deploy; change a listing |
| 16 | Indexes + plan close (solo) | Not started | 15 | solo | Confirm every earlier row is Done. Set Status Done (date) in this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated unchanged.| All four statuses are Done (date); phase 16 Done | Mark Done with an open gated phase; start another plan |

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 4 open-season views | Phase 5 season math | (wait) |

Phase 5 depends on phase 2, phase 4 depends on phase 3, so they can share a wave only when both Depends are Done. They use different letters, so the dispatcher runs the lower number first. Do not pair phase 8 with phase 9.

**Solo:** 1, 8, 9, 10, 12, 13, 14, 16

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`
