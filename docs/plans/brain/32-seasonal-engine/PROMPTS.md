# KK Brain seasonal engine — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/32-seasonal-engine phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/32-seasonal-engine-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/32-seasonal-engine phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 32); docs/plans/brain/13-restock-parcel/README.md; docs/plans/brain/14-listing-acts/README.md; docs/plans/brain/15-bundles-engine/README.md; docs/plans/brain/01-foundation/CHANNELS.md; supabase/functions/_shared/brainExperimentCore.ts (canonicalLever, windowFor); supabase/functions/_shared/brainLogCore.ts THEME_LEVERS; supabase/functions/_shared/brainPulseUtils.ts PulseItem theme union; supabase/config.toml. Confirm _shared/brainLog.ts exists. Search migrations for a season column and for 20270219.

Do: If plan 13, 14, or 15 Status does not start with Done, or brainLog.ts is missing, stop and leave this plan Not started. Do not create those files. Otherwise mark this plan, both indexes, and the roadmap Active. Set Auto-chain on and leave Auto-run-gated off. Under "Phase 1 findings", record whether a season column exists, whether parcelProposal.ts and a plan 06 score module exist, that canonicalLever("season") is season and windowFor("season") is null, the function count, and that no supabase/migrations/20270219* file exists and no other plan README reserves 20270219. Do not take 20270218 or 20270220.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: add a table; call eBay; invent a moving-holiday date; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Season calendar defaults

```text
Do KK brain/32-seasonal-engine phase 2.

Read: README decisions; PHASES phase 2.

Do: Write SEASONS.md with winter_beanie 2026-11-01 to 2027-02-15, christmas event 2026-12-25 window 2026-11-15 to 2026-12-24, valentines event 2027-02-14 window 2027-01-10 to 2027-02-14, july4 event 2027-07-04 window 2027-06-15 to 2027-07-04, halloween event 2027-10-31 window 2027-10-01 to 2027-10-31, and inactive easter, mothers_day, back_to_school. Lead 35 days. Share 25. Define in_window, in_lead, and 14-day post_season.

Exit when: the file matches those dates; phase 2 is Done.
Do not: apply SQL; change a listing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Season tables and seed

```text
Do KK brain/32-seasonal-engine phase 3.

Read: SEASONS.md; PHASES phase 3; supabase/migrations/20261117_brain_act_log.sql.

Do: Add supabase/migrations/20270219_brain_seasons.sql creating brain_seasons (slug, name, event_on, lead_days default 35, window_start, window_end, themed_share_pct check between 25 and 50, active) and brain_sku_season_tags (product_id, season_slug, source). RLS on, admin SELECT via COALESCE(public.is_admin(), false), service role all, revoke anon/public, grant authenticated SELECT only. Seed the fixed seasons. Insert winter_beanie tags for products.code in KK-0001, KK-0016, KK-0017, KK-0022, KK-0035 only when the row exists. Leave easter, mothers_day, and back_to_school inactive with null dates. Lead 35 and post-season 14 are calendar columns, not windowFor days.

Exit when: the file matches that seed and does not hard-fail on a missing code; phase 3 is Done.
Do not: apply it; drop a column; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Open-season views

```text
Do KK brain/32-seasonal-engine phase 4.

Read: README; PHASES phase 4; the phase 3 migration.

Do: Add supabase/migrations/20270219b_v_brain_season_open.sql creating v_brain_season_open (in_window, in_lead, post_season, themed_share_pct) and v_brain_sku_in_season. Set security_invoker = true. Revoke anon and public. Grant authenticated SELECT.

Exit when: the file exists and grants SELECT to authenticated only; phase 4 is Done.
Do not: apply it; edit parcelProposal.ts; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Season math module

```text
Do KK brain/32-seasonal-engine phase 5.

Read: SEASONS.md; PHASES phase 5.

Do: Add supabase/functions/_shared/brainSeason.ts. Clamp themed share to 25 through 50. in_window is today inside the window. in_lead is the lead_days before window_start. post_season is 14 days after window_end. No fetch.

Exit when: `node scripts/brain/32-seasonal-engine-p5-selftest.mjs` exits 0; phase 5 is Done.
Do not: call eBay; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Proposal module

```text
Do KK brain/32-seasonal-engine phase 6.

Read: README + PHASES phase 6; brainSeason.ts.

Do: Add supabase/functions/_shared/brainSeasonProposals.ts. Payloads: season_parcel, season_tilt (title and bundle text aimed at plans 14 and 15), ad posture text aimed at plan 16, season_stop (site fire-sale note for plan 17 and a stop-restock note for plan 13). Every payload's decision lever is season. Do not call windowFor and do not hardcode an experiment day count. Refuse brand names, medical claims, and off-platform contact. If a plan 27 helper file exists, call it. Do not call ebay-manage-listing, ebay-manage-ads, or a promotions insert. Do not insert brain_experiments.

Exit when: `node scripts/brain/32-seasonal-engine-p6-selftest.mjs` exits 0; phase 6 is Done.
Do not: apply a title or an ad; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Module fixtures

```text
Do KK brain/32-seasonal-engine phase 7.

Read: brainSeason.ts; brainSeasonProposals.ts; SEASONS.md.

Do: Node self-test (no Deno): share 10 clamps to 25 and 80 clamps to 50; fixture date 2026-12-06 is inside christmas and winter_beanie; a medical phrase is refused; post_season lasts 14 calendar days from the row. Assert windowFor("season") is null and the module does not hardcode an experiment length. Run those tests only.

Exit when: `node scripts/brain/32-seasonal-engine-p7-selftest.mjs` exits 0; phase 7 is Done.
Do not: call eBay; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 8 - Pulse scan and calendar mode

```text
Do KK brain/32-seasonal-engine phase 8. SOLO.

Read: README + PHASES phase 8; brain-ebay-pulse/index.ts; brainSeason.ts; brainSeasonProposals.ts; _shared/brainLog.ts; brainPulseUtils.ts PulseItem; brainLogCore.ts THEME_LEVERS.

Do: Add modes season_scan and season_upsert to the mode union and return before runAllSensors. Keep preview, send, and store. Add season_parcel, season_tilt, and season_stop to PulseItem["theme"] and to THEME_LEVERS in brainLogCore.ts, each mapped to season. Scan is light and inserts one bell per open window per day with decision_id and an idempotent dedupe_key. Upsert is admin-only, updates one brain_seasons row, and writes lever season via insertDecision (status proposed). If the decision write fails, do not update the row. Do not insert brain_experiments. Do not hardcode experiment days. No marketplace call. No authenticated UPDATE grant.

Exit when: `node scripts/brain/32-seasonal-engine-p8-selftest.mjs` exits 0; both modes exist; phase 8 is Done.
Do not: deploy; call eBay; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Parcel themed-share hook

```text
Do KK brain/32-seasonal-engine phase 9. SOLO.

Read: README + PHASES phase 9; supabase/functions/_shared/parcelProposal.ts; the open-season view SQL.

Do: If parcelProposal.ts is missing, stop Blocked on plan 13. Otherwise, when v_brain_season_open has an in_lead or in_window row, use that themed_share_pct and brain_sku_season_tags. On a view error, keep the existing 25% and beanie fallback.

Exit when: the file reads the view and still has the fallback; `node scripts/brain/32-seasonal-engine-p9-selftest.mjs` exits 0; phase 9 is Done.
Do not: deploy; place an order; remove the fallback; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 - Score and revive contract

```text
Do KK brain/32-seasonal-engine phase 10. SOLO.

Read: README + PHASES phase 10; docs/plans/brain/08-revive-workflow/README.md; Phase 1 findings for the score file path.

Do: Write SEASON-SCORE.md. A SKU in v_brain_sku_in_season keeps 90-day velocity and is not dead on a quiet 30 days. If the plan 06 score file exists, add a read of the view and do not add a second score. If brainRevive.ts exists, leave its 90-day start rule as it is and name that file in the doc.

Exit when: the doc exists; any code change only reads the view; phase 10 is Done.
Do not: add a profit formula; end a listing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Phone calendar editor

```text
Do KK brain/32-seasonal-engine phase 11.

Read: README phone decision; PHASES phase 11; one existing admin page shell.

Do: Add pages/admin/seasons.html and js/admin/brainSeasons.js. List seasons. Edit event_on, window dates, and themed share. Save posts season_upsert. Large Save. Stack the form on a narrow screen. If pages/admin/brain.html exists, mount the same script. Do not update the table from the browser.

Exit when: node --check passes; Save posts season_upsert; phase 11 is Done.
Do not: edit adminNav.js; push to main; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Bell deep link

```text
Do KK brain/32-seasonal-engine phase 12. SOLO.

Read: js/shared/adminNav.js; PHASES phase 12.

Do: Themes season_parcel, season_tilt, and season_stop link to /pages/admin/seasons.html. Do not change stock_sync.

Exit when: the three themes exist and stock_sync is unchanged; phase 12 is Done.
Do not: push to main; call an act function; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Apply, deploy, and push (gated)

```text
Do KK brain/32-seasonal-engine phase 13. SOLO.
**Auto-run-gated:** on — covered by Justin's t201u full-run approval (migrations, deploys, scoped pushes). Do not wait for another go.

Read: README + PHASES phase 13; both 20270219 migration files; supabase/config.toml.

Do:
1. Confirm supabase/config.toml gained no new function block and no new folder under supabase/functions/.
2. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270219_brain_seasons.sql
3. node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270219b_v_brain_season_open.sql
4. node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_seasons,brain_sku_season_tags --views v_brain_season_open,v_brain_sku_in_season
   Require the output to contain RLS_AUDIT_PASSED.
5. supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt
6. node scripts/supabase/invoke-brain-pulse.mjs --unauth-check
7. Work in the temp worktree %TEMP%\kk-p32-fix (plan 32 files staged on main a4f91d2). If origin/main moved, rebase onto it without force; keep plan 57 changes in brain.html, index.js, tabs.js, activity.js. Commit and push (no force) only these paths: supabase/migrations/20270219_brain_seasons.sql, supabase/migrations/20270219b_v_brain_season_open.sql, supabase/functions/brain-ebay-pulse/index.ts, supabase/functions/_shared/brainSeason.ts, supabase/functions/_shared/brainSeasonProposals.ts, supabase/functions/_shared/brainPulseUtils.ts, supabase/functions/_shared/brainLogCore.ts, supabase/functions/_shared/parcelProposal.ts, pages/admin/seasons.html, js/admin/brainSeasons.js, js/shared/adminNav.js, supabase/functions/_shared/brainSeasonMode.ts, supabase/functions/_shared/brainScore.ts, pages/admin/brain.html (merged: a4f91d2 + seasons mount), scripts/brain/32-seasonal-engine-*-selftest.mjs, docs/plans/brain/32-seasonal-engine/. Before applying, run node scripts/brain/32-seasonal-engine-sku-view-selftest.mjs. Do not bundle unrelated dirty files from the local checkout (products.html, listingDraft.js, personal files).
Record the 401. Never supabase db push. Never supabase functions download.

Exit when: both files are applied; pulse is deployed; the 401 is recorded; only those paths are pushed; phase 13 is Done.
Do not: revise a listing; change an ad; insert a promotion; schedule a cron.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Live calendar evidence (gated)

```text
Do KK brain/32-seasonal-engine phase 14. SOLO.
**Auto-run-gated:** on — covered by Justin's t201u full-run approval. Do not wait for another go.

Read: README + PHASES phase 14; pages/admin/seasons.html.

Do:
1. node scripts/supabase/brain-exec-sql.mjs --query "select slug, in_window, in_lead, post_season, themed_share_pct from public.v_brain_season_open"
2. On the phone seasons page, save themed share 25 through season_upsert. Do not mint a JWT and do not call eBay.
3. node scripts/supabase/brain-exec-sql.mjs --query "select id, lever, status from public.brain_decisions where lever = 'season' order by ts desc limit 5"
4. Confirm one season_tilt bell exists with a non-null decision_id and a dedupe_key. If the scan writes it, the payload lever stays season and window days stay null.
Write EVIDENCE.md with the open slugs, the decision id, and the bell id. Do not DELETE brain_decisions.

Exit when: evidence lists open slugs, one decision id (lever season), and one bell id; phase 14 is Done.
Do not: apply a title, ad, or bundle; order a parcel; deploy; schedule a cron; hardcode experiment days.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 14 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 15 - Ops runbook

```text
Do KK brain/32-seasonal-engine phase 15.

Read: README, EVIDENCE.md, SEASON-SCORE.md, SEASONS.md.

Do: Write RUNBOOK.md: edit a season on the phone, the 25 to 50 share, proposals versus acts, the 14-day post-season column, and that moving holidays stay inactive until event_on is set. State that the decision lever is season and windowFor("season") is null. Link the evidence and SEASON-SCORE.md.

Exit when: the runbook exists and links the evidence; phase 15 is Done.
Do not: deploy; change a listing; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 15 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 16 - Indexes + plan close (solo)

```text
Do KK brain/32-seasonal-engine phase 16. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-15 are Done, including gated 13 and 14. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Leave Auto-run-gated off.

Exit when: those four statuses say Done (date); phase 16 is Done.
Do not: mark Done with a gated phase still open; start another plan's code; pass -Chain.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 16 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
