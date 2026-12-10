# KK Brain new-item sourcing — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/new-item-sourcing phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/19-new-item-sourcing-pN-selftest.mjs`. This plan does not schedule cron and does not run Pulse modes `preview`, `send`, or `store`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/new-item-sourcing phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 19 and its open-decision row; FUTURE.md sourcing and Baestao sections; DO-NOT-LIST.md; parcelPlanMath.js (FALLBACK_MODEL, MIN_CHARGED_KG, chargedKg); import-from-1688/index.ts header; js/admin/parcelImports/parser/baestaoParser.js; supabase/functions/_shared/ebayDoNotList.ts; brainExperimentCore.ts canonicalLever and windowFor; plans 05, 09, 13, and 17 status lines.

Do: If plan 05, 09, 13, or 17 Status does not start with Done, or brainLog.ts / brain_settings / brain-ebay-pulse/index.ts / pages/admin/brain.html / parcelPlanMath.js are missing, stop and leave Not started. Otherwise mark brain/19-new-item-sourcing Active on the plan README, both indexes, and the roadmap; set **Auto-chain:** on and leave **Auto-run-gated:** on. Write "Phase 1 findings": do-not-list codes you re-read; that loadEbayDoNotListProductIds returns an empty set on error (and the code helpers return false on error); the math fallbacks 300, 55, 1.25, fx 7.21, min charged kg 0.5, and chargedKg = rawGrams * volumeFactor / 1000; that import-from-1688 does not search; that Baestao in repo is a file parser; that canonicalLever("supplier") is supplier and windowFor("supplier") is null; that trial_sku is not an alias; prefix 20270206 is free. Write the MCP evaluation: do not enable.

Exit when: findings and the evaluation are in the README; phase 1 Done.
Do not: call Apify or a supplier; add a function; edit parcelPlanMath.js or brainExperimentCore.ts; promote if a dep is missing.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Research ban-risk policy

```text
Do KK brain/new-item-sourcing phase 2.

Read: README + PHASES phase 2; CHANNELS research posture.

Do: Write docs/ops/brain-research-ban-risk.md. Allowed: official APIs, first-party data, quotes Justin pastes. Not allowed: eBay-page scrape, the eBay sold-listings Apify actor, the 1688 image-search actor, until a later written risk accept. State that this plan does not grant that accept. State that import-from-1688 is out of scope.

Exit when: the file states those bans; phase 2 Done.
Do not: run a scraper; call Apify.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Landed math module

```text
Do KK brain/new-item-sourcing phase 3.

Read: README + PHASES phase 3; parcelPlanMath.js (cite it, do not import it). Use the phase 1 fallbacks.

Do: Add supabase/functions/_shared/brainTrialMath.ts. Compute unit CNY + seller freight + inbound (chargedKg = (rawGrams * volumeFactor) / 1000, shipCny = fixedCny + perKgCny * max(chargedKg, 0.5), fallbacks 300, 55, 1.25, fxRate 7.21) + US label + fees + ads. Return profit versus about $2 and a bundle-path note. Pure function.

Exit when: `node scripts/brain/19-new-item-sourcing-p3-selftest.mjs` exits 0; the fallbacks 300, 55, 1.25, 7.21, and 0.5 appear in the file; phase 3 Done.
Do not: import the browser module; call a network.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 4 - Trial table migration file

```text
Do KK brain/new-item-sourcing phase 4.

Read: README + PHASES phase 4; supabase/migrations/20261117_brain_act_log.sql.

Do: Write supabase/migrations/20270206_brain_trial_candidates.sql for public.brain_trial_candidates with working_name, source (baestao, 1688, alibaba, aliexpress, other), demand_note, landed jsonb, hard_no_flags text array, channel_fit, status (proposed, shortlisted, rejected), estimated_cost_usd, decision_id, is_test default false, created_at, created_by. RLS on, admin read via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only. Header says NOT APPLIED.

Exit when: the file matches that RLS pattern and is not applied; phase 4 Done.
Do not: apply it; grant insert to authenticated; use prefix 20270205.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Hard-no and channel-fit module

```text
Do KK brain/new-item-sourcing phase 5.

Read: README findings + PHASES phase 5; DO-NOT-LIST.md; ebayDoNotList.ts (to avoid it, not to call it).

Do: Add supabase/functions/_shared/brainTrialPolicy.ts. Refuse branded or IP unless the paste says the channel clearly allows it. Flag liquids and electronics and leave them proposed. eBay shortlist only when the caller passes a products row that was read without error and ebay_do_not_list === false. A do-not-list name or code, a null flag, a missing row, or a lookup error is site-only and cannot be shortlisted for eBay. Do not import loadEbayDoNotListProductIds, isEbayDoNotListProduct, or isEbayDoNotListProductCode. Shortlist helper: at most 4 SKUs and about $50 total, else refuse.

Exit when: `node scripts/brain/19-new-item-sourcing-p5-selftest.mjs` exits 0; null, error, and a do-not-list name cannot get channel ebay; phase 5 Done.
Do not: auto-shortlist a flagged liquid or electronic; treat an empty id set as clearance.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Trial modes on Pulse

```text
Do KK brain/new-item-sourcing phase 6. SOLO.

Read: README + PHASES phase 6; brain-ebay-pulse/index.ts Mode union and the runAllSensors branch; brainTrialMath.ts; brainTrialPolicy.ts; brainLog.ts insertDecision; brain_settings acts_enabled. Require brainLog.ts and brain_settings. If either is missing, mark Blocked and do not create those files.

Do: If brain-ebay-pulse has uncommitted edits from another plan, stop and say so. Add admin modes trial_preview, trial_save, and trial_reject to the Mode union and branch them before runAllSensors. Keep preview, send, store, score, evaluate, heartbeat, chat, support, and restock. Preview returns math and flags and writes zero rows. Save inserts a candidate (is_test from the body) and a decision with status proposed, lever supplier, usage_class light. Refuse the save when settings cannot be read or acts_enabled is not true. Refuse an eBay shortlist unless ebay_do_not_list === false on a direct read. Reject sets candidate status rejected, keeps the row, and may transition the decision only proposed to dismissed. No outbound HTTP. No experiment row. Do not hardcode 14 or 21.

Exit when: `node scripts/brain/19-new-item-sourcing-p6-selftest.mjs` exits 0; the source scan shows the branch before runAllSensors and no outbound HTTP in the new modes; phase 6 Done.
Do not: deploy; call 1688, Apify, or eBay; edit brainExperimentCore.ts; add a trial_sku alias.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Prove the pulse edit by reading source. Do not import brain-ebay-pulse/index.ts.
```

## Phase 7 - Find supplier alts button

```text
Do KK brain/new-item-sourcing phase 7.

Read: README + PHASES phase 7; pages/admin/brain.html; the mode names from phase 6. Stop if another Active plan is editing brain.html.

Do: Add js/admin/brainSourcing.js and one sourcing section on brain.html. Fields: working name, source, demand note, unit CNY, seller freight, grams, fees, ads, channel. Submit calls trial_preview, then trial_save or trial_reject on brain-ebay-pulse. Escape text. No fetch except that function.

Exit when: `node --check js/admin/brainSourcing.js` passes; brain.html contains the section; phase 7 Done.
Do not: call a supplier; edit adminNav.js or pulse.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Parcel trial-slot helper

```text
Do KK brain/new-item-sourcing phase 8.

Read: README + PHASES phase 8; brainTrialMath.ts; brainTrialPolicy.ts; plan 13 README for the proposal words it uses.

Do: Add supabase/functions/_shared/brainTrialSlot.ts. From shortlisted rows, return at most 4 SKUs totaling at most about $50, with landed fields the parcel proposal can attach. Refuse an over-cap set. Do not write an order. Do not include a row whose channel is ebay unless ebay_do_not_list === false.

Exit when: `node scripts/brain/19-new-item-sourcing-p8-selftest.mjs` exits 0; phase 8 Done.
Do not: edit parcelPlanMath.js; purchase anything.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Apply trial table (GATED)

```text
Do KK brain/new-item-sourcing phase 9. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI below.

Read: README + PHASES phase 9; supabase/migrations/20270206_brain_trial_candidates.sql.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270206_brain_trial_candidates.sql` (never `supabase db push`).
2. `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_trial_candidates` and require the output to contain RLS_AUDIT_PASSED.
3. Record both results in EVIDENCE.md.
Do not: save a candidate; deploy; invoke Pulse; schedule cron; print secrets.

Exit when: the table exists, anon has no grant, and EVIDENCE.md has the audit line; phase 9 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 9 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 10 - Redeploy Pulse modes (GATED)

```text
Do KK brain/new-item-sourcing phase 10. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI below.

Read: README + PHASES phase 10; supabase/config.toml `[functions.brain-ebay-pulse]`.

Do:
1. Re-check the deployed function count (must not add a function).
2. `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (never `functions download` in the repo root).
3. `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --unauth-check` and require HTTP 401.
4. Record the 401 line and the unchanged count in EVIDENCE.md.
Do not: create a brain-sourcing function; call a supplier; run --mode preview, send, or store; schedule cron.

Exit when: 401 is confirmed and the count is unchanged; phase 10 Done.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 10 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Dry smoke one candidate (GATED)

```text
Do KK brain/new-item-sourcing phase 11. SOLO.
**Auto-run-gated:** on — owner standing go 2026-12-07. Smojo uses the local CLI below. Standing go covers this smoke because the quote is fictional, is_test is true, and the modes do no outbound HTTP (no marketplace write, no spend, no customer email or push, no push to main).

Read: README + PHASES phase 11; the phase 6 request body fields.

Do: Use one fictional quote (working_name fictional-trial, source other, small CNY and grams). is_test true. In order:
1. `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --body '{"mode":"trial_preview","is_test":true,"working_name":"fictional-trial","source":"other","unit_cny":10,"grams":100}'`
2. `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --body '{"mode":"trial_save","is_test":true,"working_name":"fictional-trial","source":"other","unit_cny":10,"grams":100}'`
3. `node scripts/supabase/invoke-brain-pulse.mjs --fn brain-ebay-pulse --body '{"mode":"trial_reject","is_test":true,"candidate_id":"<id from trial_save>"}'`
Record the candidate id and decision id in EVIDENCE.md and the README. Confirm candidate status rejected and that no payment ran. Do not DELETE brain_decisions.

Exit when: both ids are recorded and status is rejected; phase 11 Done.
Do not: pay a supplier; scrape; enable Baestao MCP; run sensor modes store, send, or preview; call Apify or 1688.

On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 11 -Status "Blocked (<reason>)"` without `-Chain`.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Sourcing runbook

```text
Do KK brain/new-item-sourcing phase 12.

Read: README + PHASES phase 12; docs/ops/brain-research-ban-risk.md.

Do: Write docs/ops/brain-trial-sourcing.md covering the button, the landed formula (including /1000, min 0.5 kg, and FX 7.21), hard nos, the eBay fail-closed rule, the $50 / 4 SKU slot, lever supplier with no experiment window, and MCP still off. Link it from this plan README.

Exit when: the file exists and the README links it; phase 12 Done.
Do not: change runtime code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/new-item-sourcing phase 13. SOLO.

Read: README + PHASES + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done and EVIDENCE.md has the rejected candidate id and decision id. Set Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README; Done (date) on the top plans index, the brain index, and the roadmap row. Leave Auto-run-gated on.

Exit when: those four say Done (date); phase 13 Done.
Do not: place a supplier order; mark Done if the reject was skipped.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 13 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
