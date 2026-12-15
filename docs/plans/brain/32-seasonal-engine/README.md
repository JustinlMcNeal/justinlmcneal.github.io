# KK Brain — seasonal engine

**Goal:** Keep seasons as rows Justin can edit on his phone, tag SKUs, and propose themed parcel share, gift titles, bundles, ad posture, and post-season stop-restock. Season tilts may apply through the existing autonomous optimizers where data-backed and capped (t201u); parcel and restock stay proposals.

**Done when:** `brain_seasons` and `brain_sku_season_tags` are live; on the evidence date the open-season view lists the windows that contain that date; a phone save changes one row through `season_upsert` and writes a decision; one `season_tilt` bell exists; no eBay title, ad, or bundle was written; plan 13's themed share reads `v_brain_season_open` when that file exists.

**Status:** Active

**Auto-chain:** on
**Gated phases:** 6 (apply, deploy, live evidence, push + close)
**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-14 (t201u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

- **Depends:** plans 13, 14, 15 Done. Batch t201u: runs in parallel with plan 57 (no shared primary files). Plan 44 Depends on this plan (shared brain-ebay-pulse).

**Trim:** Trimmed 2026-12-14 from 16 to 6 phases. Scope change (t201u): may apply season tilts through the existing autonomous optimizers where data-backed and capped; parcel and restock stay proposals. Must deliver `v_brain_sku_in_season` (columns `sku`, `seasonal`, `in_season`) so plan 50 revive has season data.

Phase 13 pushes the seasons page and adminNav.js to main.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../13-restock-parcel/`](../13-restock-parcel/) · [`../14-listing-acts/`](../14-listing-acts/) · [`../15-bundles-engine/`](../15-bundles-engine/) · [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · [`../01-foundation/SKU-SCORE.md`](../01-foundation/SKU-SCORE.md)

> Note 2026-12-14 (t201u): this plan is trimmed to 6 phases (see PHASES.md). Older phase numbers below refer to the 16-phase draft. Phase 6 now does apply, deploy, live evidence, push and close. Season tilts may apply through existing autonomous optimizers where data-backed and capped; parcel and restock stay proposals.

## Why

Plan 13 hardcodes a 25% themed share and, if no season column exists, a Nov-Feb beanie list (KK-0001, KK-0016, KK-0017, KK-0022, KK-0035). CHANNELS.md already wants Christmas, Valentine's, July 4th, and a 25-50% themed parcel about five weeks ahead. SKU-SCORE and plan 08 already use 90-day sales so a quiet week is not "dead." This plan turns the calendar into data those plans can read, and it proposes the gift tilt. Plans 14, 15, 16, and 17 remain the actuators.

## What the 2026-12-09 audit fixed

| Gap | Fix |
|---|---|
| Depends stopped only if plan 13 was not Done. `brainLog.ts` was checked in phase 8. | Hard-stop unless plans **13**, **14**, and **15** Status start with `Done` and `_shared/brainLog.ts` exists. Do not recreate the log. |
| Locks put `THEME_LEVERS` on `brainPulseUtils.ts`. Shared files omitted utils and `brainLogCore.ts`, and solo-locked `brain-safe-act`, sensors, and `amazonAuthUtils.ts`. | Wire `season_parcel`, `season_tilt`, and `season_stop` on `PulseItem` and on `brainLogCore` `THEME_LEVERS` (each → `season`). Solo locks: pulse, `parcelProposal.ts`, utils, log core, `adminNav.js`. Do not edit safe-act, sensors, or Amazon auth. |
| Decision levers were `season_calendar` and `season_tilt`. Those tokens are not `canonicalLever` keys. | Decision lever is `season`. `canonicalLever("season")` is `season`. `windowFor("season")` is null. Do not hardcode experiment days. Lead 35 and post-season 14 stay columns on the row. Do not insert `brain_experiments`. |
| Gated prompts said "Auto runs…" and pasted Cron, rollback, and generic pulse CLI. Close used `-Chain`. | Phase 13 applies the two `20270219` files, deploys pulse, runs `--unauth-check`, then pushes only the named paths. Phase 14 reads the view and records one phone save. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/seasonal-engine`. | `"complete plan 32-seasonal-engine"`. |
| Prefix `20270219` was only a reservation. | Free on 2026-12-09: no `supabase/migrations/20270219*` file. Neighbors: plan 31 `20270218`, plan 33 `20270220`. |
| Gated work includes a push to main. | **Auto-run-gated** stays off. Standing go does not cover that push. |

## Not this plan

- Applying a title, creating a bundle, changing an ad rate, or inserting a site promotion.
- Ordering a parcel (plan 13).
- Rewriting plan 08's checklist. The contract says: a SKU in `v_brain_sku_in_season` with 90-day sales is not dead. Plan 08 already requires 90 quiet days before revive starts.
- A new edge function. Scan and calendar saves are modes on `brain-ebay-pulse`.
- Inventing Easter, Mother's Day, or back-to-school dates. Those rows ship inactive until Justin sets `event_on`.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **13**, **14**, and **15** Status start with `Done`, and `_shared/brainLog.ts` exists. Phase 1 stops and leaves Not started otherwise. Do not recreate the log. |
| Calendar | Rows, not code. Justin edits them on the phone. Lead default 35 days. Themed share default 25, allowed range 25 to 50. |
| Fixed seeds | winter_beanie 2026-11-01 to 2027-02-15; christmas event 2026-12-25, window 2026-11-15 to 2026-12-24; valentines event 2027-02-14, window 2027-01-10 to 2027-02-14; july4 event 2027-07-04, window 2027-06-15 to 2027-07-04; halloween event 2027-10-31, window 2027-10-01 to 2027-10-31. Lead 35. Share 25. Active. |
| Moving dates | easter, mothers_day, and back_to_school are inactive with null dates until Justin sets them. |
| Tags | Seed winter_beanie only for those five codes, and only where `products.code` matches. Other seasons start with zero tags. |
| Open | `in_window` is today inside window_start and window_end. `in_lead` is the 35 days before window_start. Themed parcel share applies in either. `post_season` is the 14 days after window_end. |
| Proposals | Bell themes `season_parcel`, `season_tilt`, `season_stop`. Each maps to lever `season` on `THEME_LEVERS`. Title and bundle text is for plans 14 and 15 to confirm. Ad text is for plan 16. Fire-sale text is for plan 17. This plan does not call those act functions and does not insert `brain_experiments`. |
| Parcel hook | If `supabase/functions/_shared/parcelProposal.ts` exists, it reads `v_brain_season_open` and the tags. If the view is missing at runtime, it keeps plan 13's 25% fallback. |
| Score | `v_brain_sku_in_season` is the flag. SEASON-SCORE.md tells plan 06 to keep 90-day velocity in the why-JSON for tagged SKUs. Do not edit the scorer unless that file already exists; if it does, read the view and do not add a second score. |
| Phone | `pages/admin/seasons.html` lists rows, edits share and dates, and saves through mode `season_upsert`. Large Save. Authenticated users have SELECT only, so the browser does not update the table directly. |
| Decision log | Calendar saves and proposals use lever `season`. `canonicalLever("season")` is `season`. `windowFor("season")` is null. Do not hardcode experiment days. Lead 35 and the 14-day post-season are columns on `brain_seasons`, not plan 07 windows. |
| Kill switch | Proposals are not marketplace acts. They do not require `acts_enabled`. They still log. |
| Usage | The daily scan is light. |
| RLS | Copy `20261117_brain_act_log.sql`. |
| Function cap | No new function. |

## Constraints

- The module fixture date 2026-12-06 sits inside the seeded christmas and winter_beanie windows. Live evidence queries `v_brain_season_open` on the run date. It does not treat the fixture as today.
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

Edits `supabase/functions/brain-ebay-pulse/index.ts` (phase 8, solo), `supabase/functions/_shared/parcelProposal.ts` (phase 9, solo), `brainPulseUtils.ts` (`PulseItem` themes only), `brainLogCore.ts` (`THEME_LEVERS` only), and `js/shared/adminNav.js` (phase 12, the three season keys only). Does not edit `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, `ebay-manage-listing`, or `ebay-manage-ads`. A score-file edit happens in phase 10 only when that file is already in the tree.

## Parallel chats

```text
OK:   phase 6 after phase 5 (different files, 6 depends on 5 so they do not run together)
NOT:  solo beside anything; this plan beside plan 13 while both edit parcelProposal.ts, or beside another editor of brain-ebay-pulse, brainPulseUtils.ts, brainLogCore.ts, or adminNav.js
```

Up to 3 chats.

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/32-seasonal-engine-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`, lever `season`. Do not transition it here. Do not DELETE `brain_decisions`. Do not insert `brain_experiments`.
- Themes `season_parcel`, `season_tilt`, and `season_stop`: add to `PulseItem["theme"]` in `brainPulseUtils.ts` and to `THEME_LEVERS` in `brainLogCore.ts`, each mapped to `season`. Phase 12 adds those three keys on `BELL_THEME_PAGES` in `adminNav.js`. Stamp `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`.
- `canonicalLever("season")` is `season`. `windowFor("season")` is null. Do not hardcode an experiment day count. Lead 35 and post-season 14 are `brain_seasons` columns.
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing. A scan applies no title, ad, or bundle.
- Solo locks for this plan: `brain-ebay-pulse/index.ts`, `parcelProposal.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, and `js/shared/adminNav.js`. Do not edit `brain-safe-act`, `brainPulseSensors.ts`, or `amazonAuthUtils.ts`. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch `season_scan` and `season_upsert` before `runAllSensors`.
- A scan that finds nothing writes zero rows.
- Reserved migration prefix `20270219`. Files: `20270219_brain_seasons.sql`, `20270219b_v_brain_season_open.sql`. Phase 1 confirms no file and no other plan already uses `20270219`. Do not take plan 31's `20270218` or plan 33's `20270220`. Views set `security_invoker = true`, revoke anon and public, and grant authenticated SELECT.

## How to execute

1. Wait until plans **13**, **14**, and **15** Status start with `Done` and `_shared/brainLog.ts` exists. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 32-seasonal-engine"`. Smojo verifies 13+14+15 are `Done` and no conflicting pulse / `parcelProposal.ts` / `adminNav.js` plan is `Active`, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/32-seasonal-engine phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 13–14 for Justin's go in that chat (standing go does not cover a push to main). After the go, run the local CLI in the PROMPTS block. Never `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated. The close mark-phase call has no `-Chain`.

## Phase 1 findings

Filled by phase 1. Empty until then.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [`../INSPIRATION.md#32-seasonal-engine`](../INSPIRATION.md#32-seasonal-engine). Sources: [`../inspiration/`](../inspiration/).
