# KK Brain seasonal engine — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/seasonal-engine phase N`.

Hard rules for every block: never call eBay, Amazon, or TikTok, never apply migrations or deploy, never spend money, never commit or push to main, never print secrets. Phases 13 and 14 are gated: workers do not run them. Auto runs those with Justin's go.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/seasonal-engine phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 32); docs/plans/brain/13-restock-parcel/README.md (25% and the beanie codes); docs/plans/brain/01-foundation/CHANNELS.md; supabase/config.toml. Search migrations for a season column.

Do: If plan 13, 14, or 15 is not Done, stop and leave this plan Not started. Otherwise mark this plan and the indexes Active. Under "Phase 1 findings", record whether a season column exists, whether parcelProposal.ts and a plan 06 score module exist, and the function count. Read only.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: add a table; call eBay; invent a moving-holiday date; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Season calendar defaults

```text
Do KK brain/seasonal-engine phase 2.

Read: README decisions; PHASES phase 2.

Do: Write SEASONS.md with winter_beanie 2026-11-01 to 2027-02-15, christmas event 2026-12-25 window 2026-11-15 to 2026-12-24, valentines event 2027-02-14 window 2027-01-10 to 2027-02-14, july4 event 2027-07-04 window 2027-06-15 to 2027-07-04, halloween event 2027-10-31 window 2027-10-01 to 2027-10-31, and inactive easter, mothers_day, back_to_school. Lead 35 days. Share 25. Define in_window, in_lead, and 14-day post_season.

Exit when: the file matches those dates; phase 2 is Done.
Do not: apply SQL; change a listing; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Season tables and seed

```text
Do KK brain/seasonal-engine phase 3.

Read: SEASONS.md; PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: Add one migration creating brain_seasons (slug, name, event_on, lead_days default 35, window_start, window_end, themed_share_pct check between 25 and 50, active) and brain_sku_season_tags (product_id, season_slug, source). RLS on, admin SELECT via COALESCE(public.is_admin(), false), service role all, revoke anon/public, grant authenticated SELECT only. Seed the fixed seasons. Insert winter_beanie tags for products.code in KK-0001, KK-0016, KK-0017, KK-0022, KK-0035 only when the row exists. Leave easter, mothers_day, and back_to_school inactive with null dates.

Exit when: the file matches that seed and does not hard-fail on a missing code; phase 3 is Done.
Do not: apply it; drop a column; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Open-season views

```text
Do KK brain/seasonal-engine phase 4.

Read: README; PHASES phase 4; the phase 3 migration.

Do: Add one migration creating v_brain_season_open (in_window, in_lead, post_season, themed_share_pct) and v_brain_sku_in_season. Revoke anon and public. Grant authenticated SELECT.

Exit when: the file exists and grants SELECT to authenticated only; phase 4 is Done.
Do not: apply it; edit parcelProposal.ts; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Season math module

```text
Do KK brain/seasonal-engine phase 5.

Read: SEASONS.md; PHASES phase 5.

Do: Add supabase/functions/_shared/brainSeason.ts. Clamp themed share to 25 through 50. in_window is today inside the window. in_lead is the lead_days before window_start. post_season is 14 days after window_end. No fetch.

Exit when: deno check passes; phase 5 is Done.
Do not: call eBay; edit brain-ebay-pulse; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Proposal module

```text
Do KK brain/seasonal-engine phase 6.

Read: README + PHASES phase 6; brainSeason.ts.

Do: Add supabase/functions/_shared/brainSeasonProposals.ts. Payloads: season_parcel, season_tilt (title and bundle text aimed at plans 14 and 15), ad posture text aimed at plan 16, season_stop (site fire-sale note for plan 17 and a stop-restock note for plan 13). Refuse brand names, medical claims, and off-platform contact. If a plan 27 helper file exists, call it. Do not call ebay-manage-listing, ebay-manage-ads, or a promotions insert.

Exit when: deno check passes; phase 6 is Done.
Do not: apply a title or an ad; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Module fixtures

```text
Do KK brain/seasonal-engine phase 7.

Read: brainSeason.ts; brainSeasonProposals.ts; SEASONS.md.

Do: Deno tests: share 10 clamps to 25 and 80 clamps to 50; 2026-12-06 is inside christmas and winter_beanie; a medical phrase is refused; post_season lasts 14 days. Run those tests only.

Exit when: deno test passes; phase 7 is Done.
Do not: call eBay; deploy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Pulse scan and calendar mode

```text
Do KK brain/seasonal-engine phase 8. SOLO.

Read: README + PHASES phase 8; brain-ebay-pulse/index.ts; brainSeason.ts; brainSeasonProposals.ts; brainLog.ts if it exists.

Do: Add modes season_scan and season_upsert. Scan is light and inserts one bell per open window per day. Upsert is admin-only, updates one brain_seasons row, and writes lever season_calendar. If the decision write fails, do not update the row. If brainLog.ts is missing, stop Blocked on plan 05. No marketplace call. No authenticated UPDATE grant.

Exit when: deno check passes; both modes exist; phase 8 is Done.
Do not: deploy; call eBay; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Parcel themed-share hook

```text
Do KK brain/seasonal-engine phase 9. SOLO.

Read: README + PHASES phase 9; supabase/functions/_shared/parcelProposal.ts; the open-season view SQL.

Do: If parcelProposal.ts is missing, stop Blocked on plan 13. Otherwise, when v_brain_season_open has an in_lead or in_window row, use that themed_share_pct and brain_sku_season_tags. On a view error, keep the existing 25% and beanie fallback.

Exit when: the file reads the view and still has the fallback; deno check passes; phase 9 is Done.
Do not: deploy; place an order; remove the fallback; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Score and revive contract

```text
Do KK brain/seasonal-engine phase 10. SOLO.

Read: README + PHASES phase 10; docs/plans/brain/08-revive-workflow/README.md; Phase 1 findings for the score file path.

Do: Write SEASON-SCORE.md. A SKU in v_brain_sku_in_season keeps 90-day velocity and is not dead on a quiet 30 days. If the plan 06 score file exists, add a read of the view and do not add a second score. If brainRevive.ts exists, leave its 90-day start rule as it is and name that file in the doc.

Exit when: the doc exists; any code change only reads the view; phase 10 is Done.
Do not: add a profit formula; end a listing; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Phone calendar editor

```text
Do KK brain/seasonal-engine phase 11.

Read: README phone decision; PHASES phase 11; one existing admin page shell.

Do: Add pages/admin/seasons.html and js/admin/brainSeasons.js. List seasons. Edit event_on, window dates, and themed share. Save posts season_upsert. Large Save. Stack the form on a narrow screen. If pages/admin/brain.html exists, mount the same script. Do not update the table from the browser.

Exit when: node --check passes; Save posts season_upsert; phase 11 is Done.
Do not: edit adminNav.js; push to main; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Bell deep link

```text
Do KK brain/seasonal-engine phase 12. SOLO.

Read: js/shared/adminNav.js; PHASES phase 12.

Do: Themes season_parcel, season_tilt, and season_stop link to /pages/admin/seasons.html. Do not change stock_sync.

Exit when: the three themes exist and stock_sync is unchanged; phase 12 is Done.
Do not: push to main; call an act function; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Apply, deploy, and push (gated)

```text
Do KK brain/seasonal-engine phase 13. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: README + PHASES phase 13 + both migration files.

Do: Confirm no new function. Apply both migrations. Deploy brain-ebay-pulse. Push only the seasons page, its script, parcelProposal.ts, and the adminNav.js season theme links. Record 401 and an unchanged function count.

Exit when: SQL is applied, the function is deployed, those files are pushed, and phase 13 is Done.
Do not: revise a listing; change an ad; insert a promotion.
```

## Phase 14 - Live calendar evidence (gated)

```text
Do KK brain/seasonal-engine phase 14. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: README + PHASES phase 14 + the seasons page.

Do: Query v_brain_season_open and record which slugs are in_window. Save one edit that leaves themed share at 25, through season_upsert, and record the decision id. Insert one season_tilt bell for an open window. Write EVIDENCE.md. Do not call ebay-manage-listing or ebay-manage-ads.

Exit when: evidence lists open slugs, one decision id, and one bell id; phase 14 is Done.
Do not: apply a title, ad, or bundle; order a parcel.
```

## Phase 15 - Ops runbook

```text
Do KK brain/seasonal-engine phase 15.

Read: README, EVIDENCE.md, SEASON-SCORE.md, SEASONS.md.

Do: Write RUNBOOK.md: edit a season on the phone, the 25 to 50 share, proposals versus acts, the 14-day post-season stop, and that moving holidays stay inactive until event_on is set. Link the evidence and SEASON-SCORE.md.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; change a listing; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/seasonal-engine phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 13 and 14. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code.
Stop.
```
