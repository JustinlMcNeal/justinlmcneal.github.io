# KK Brain — seasonal engine

**Goal:** Keep seasons as rows Justin can edit on his phone, tag SKUs, and propose themed parcel share, gift titles, bundles, ad posture, and post-season stop-restock. Do not apply those tilts here.

**Done when:** `brain_seasons` and `brain_sku_season_tags` are live; on the evidence date the open-season view lists the windows that contain that date; a phone save changes one row through `season_upsert` and writes a decision; one `season_tilt` bell exists; no eBay title, ad, or bundle was written; plan 13's themed share reads `v_brain_season_open` when that file exists.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 13, 14
**Auto-run-gated:** off

Phase 13 pushes the seasons page and adminNav.js to main.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../13-restock-parcel/`](../13-restock-parcel/) · [`../14-listing-acts/`](../14-listing-acts/) · [`../15-bundles-engine/`](../15-bundles-engine/) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md)

## Why

Plan 13 hardcodes a 25% themed share and, if no season column exists, a Nov-Feb beanie list (KK-0001, KK-0016, KK-0017, KK-0022, KK-0035). CHANNELS.md already wants Christmas, Valentine's, July 4th, and a 25-50% themed parcel about five weeks ahead. SKU-SCORE and plan 08 already use 90-day sales so a quiet week is not "dead." This plan turns the calendar into data those plans can read, and it proposes the gift tilt. Plans 14, 15, 16, and 17 remain the actuators.

## Not this plan

- Applying a title, creating a bundle, changing an ad rate, or inserting a site promotion.
- Ordering a parcel (plan 13).
- Rewriting plan 08's checklist. The contract says: a SKU in `v_brain_sku_in_season` with 90-day sales is not dead. Plan 08 already requires 90 quiet days before revive starts.
- A new edge function. Scan and calendar saves are modes on `brain-ebay-pulse`.
- Inventing Easter, Mother's Day, or back-to-school dates. Those rows ship inactive until Justin sets `event_on`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 13, 14, and 15 Done. Phase 1 stops if 13 is not Done. 14 and 15 must be Done because proposals point at their confirm paths. |
| Calendar | Rows, not code. Justin edits them on the phone. Lead default 35 days. Themed share default 25, allowed range 25 to 50. |
| Fixed seeds | winter_beanie 2026-11-01 to 2027-02-15; christmas event 2026-12-25, window 2026-11-15 to 2026-12-24; valentines event 2027-02-14, window 2027-01-10 to 2027-02-14; july4 event 2027-07-04, window 2027-06-15 to 2027-07-04; halloween event 2027-10-31, window 2027-10-01 to 2027-10-31. Lead 35. Share 25. Active. |
| Moving dates | easter, mothers_day, and back_to_school are inactive with null dates until Justin sets them. |
| Tags | Seed winter_beanie only for those five codes, and only where `products.code` matches. Other seasons start with zero tags. |
| Open | `in_window` is today inside window_start and window_end. `in_lead` is the 35 days before window_start. Themed parcel share applies in either. `post_season` is the 14 days after window_end. |
| Proposals | Bell themes `season_parcel`, `season_tilt`, `season_stop`. Title and bundle text is for plans 14 and 15 to confirm. Ad text is for plan 16. Fire-sale text is for plan 17. This plan does not call those act functions. |
| Parcel hook | If `supabase/functions/_shared/parcelProposal.ts` exists, it reads `v_brain_season_open` and the tags. If the view is missing at runtime, it keeps plan 13's 25% fallback. |
| Score | `v_brain_sku_in_season` is the flag. SEASON-SCORE.md tells plan 06 to keep 90-day velocity in the why-JSON for tagged SKUs. Do not edit the scorer unless that file already exists; if it does, read the view and do not add a second score. |
| Phone | `pages/admin/seasons.html` lists rows, edits share and dates, and saves through mode `season_upsert`. Large Save. Authenticated users have SELECT only, so the browser does not update the table directly. |
| Decision log | Calendar saves and proposals use lever `season_calendar` or `season_tilt`. |
| Kill switch | Proposals are not marketplace acts. They do not require `acts_enabled`. They still log. |
| Usage | The daily scan is light. |
| RLS | Copy `20261117_brain_act_log.sql`. |
| Function cap | No new function. |

## Constraints

- On 2026-12-06 the seed expects winter_beanie and christmas to be in window. Evidence must query the view rather than assume that.
- Gift copy must not add a brand, a medical claim, or an off-platform contact. If plan 27's policy helper file exists, call it. If not, the proposal module refuses those phrases itself.
- Admin JS goes live on push. Only phase 13 pushes the seasons page and the bell link.
- Do not edit `ebay-manage-listing`, `ebay-manage-ads`, or `relist-ebay-from-product`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Themed share, 25% or 50%? | 25, stored on the row. The phone editor accepts 25 through 50. |
| Which SKUs are seasonal besides the five beanies? | None. Tag them on the phone. Missing beanie codes are skipped, not invented. |
| Easter, Mother's Day, back-to-school dates? | Inactive until you set `event_on`. |
| Auto-apply a gift title or ad change? | No. Propose only. Plans 14, 15, 16, and 17 confirm. |

## Shared files

Edits `supabase/functions/brain-ebay-pulse/index.ts` (phase 8, solo), `supabase/functions/_shared/parcelProposal.ts` (phase 9, solo), and `js/shared/adminNav.js` (phase 12, solo). Does not edit `brainPulseSensors.ts`, `ebay-manage-listing`, or `ebay-manage-ads`. A score-file edit happens in phase 10 only when that file is already in the tree.

## Parallel chats

```text
OK:   phase 6 after phase 5 (different files, 6 depends on 5 so they do not run together)
NOT:  solo beside anything; this plan beside plan 13 while both edit parcelProposal.ts, or beside another editor of brain-ebay-pulse or adminNav.js
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/32-seasonal-engine-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270219`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Season windows are calendar rows in `brain_seasons`. They are not plan 07 experiment windows. Do not copy `windowFor` day counts into the season math, and do not hardcode an experiment length here.
- A scan applies no title, ad, or bundle. Theme `season_tilt` goes on `PulseItem["theme"]` and `THEME_LEVERS` and on `BELL_THEME_PAGES` in the adminNav edit.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/seasonal-engine`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Phase 1 findings

Filled by phase 1. Empty until then.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#32-seasonal-engine`](../INSPIRATION.md#32-seasonal-engine). Sources: [`../inspiration/`](../inspiration/).
