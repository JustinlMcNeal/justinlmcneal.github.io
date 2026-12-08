# KK Brain new-item sourcing — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/new-item-sourcing phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/19-new-item-sourcing-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/new-item-sourcing phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME plan 19 and its open-decision row; FUTURE.md sourcing and Baestao sections; DO-NOT-LIST.md; parcelPlanMath.js fallbacks; import-from-1688/index.ts header; js/admin/parcelImports/parser/baestaoParser.js; plans 13 and 17 status lines.

Do: If 13 or 17 is not Done, write the blocker and stop. If both are Done, mark this plan Active. Write findings: do-not-list codes you re-read, the math fallbacks, that import-from-1688 does not search, that Baestao in repo is a file parser. Write the MCP evaluation: do not enable.

Exit when: findings and the evaluation are in the README; phase 1 Done.
Do not: call Apify or a supplier; add a function; edit parcelPlanMath.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Research ban-risk policy

```text
Do KK brain/new-item-sourcing phase 2.

Read: README + PHASES phase 2; CHANNELS research posture.

Do: Write docs/ops/brain-research-ban-risk.md. Allowed: official APIs, first-party data, quotes Justin pastes. Not allowed: eBay-page scrape, the eBay sold-listings Apify actor, the 1688 image-search actor, until a later written risk accept. State that this plan does not grant that accept.

Exit when: the file states those bans; phase 2 Done.
Do not: run a scraper; call Apify.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Landed math module

```text
Do KK brain/new-item-sourcing phase 3.

Read: README + PHASES phase 3; parcelPlanMath.js (cite it, do not import it).

Do: Add supabase/functions/_shared/brainTrialMath.ts. Compute unit CNY + seller freight + inbound (fixedCny + perKgCny * chargedKg, chargedKg = rawGrams * volumeFactor, fallbacks 300, 55, 1.25) + US label + fees + ads. Return profit versus about $2 and a bundle-path note. Pure function.

Exit when: `node scripts/brain/19-new-item-sourcing-p3-selftest.mjs` exits 0; the three fallbacks appear in the file; phase 3 Done.
Do not: import the browser module; call a network.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 4 - Trial table migration file

```text
Do KK brain/new-item-sourcing phase 4.

Read: README + PHASES phase 4; supabase/migrations/20261117_brain_act_log.sql.

Do: Write public.brain_trial_candidates with working_name, source (baestao, 1688, alibaba, aliexpress, other), demand_note, landed jsonb, hard_no_flags text array, channel_fit, status (proposed, shortlisted, rejected), estimated_cost_usd, decision_id, created_at, created_by. RLS on, admin read via COALESCE(public.is_admin(), false), service role all, revoke anon and public, grant authenticated SELECT only.

Exit when: the file matches that RLS pattern; phase 4 Done.
Do not: apply it.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Hard-no and channel-fit module

```text
Do KK brain/new-item-sourcing phase 5.

Read: README findings + PHASES phase 5; DO-NOT-LIST.md.

Do: Add supabase/functions/_shared/brainTrialPolicy.ts. Refuse branded or IP unless the paste says the channel clearly allows it. Flag liquids and electronics and leave them proposed. A do-not-list name is site-only and cannot be shortlisted for eBay. Shortlist helper: at most 4 SKUs and about $50 total.

Exit when: `node scripts/brain/19-new-item-sourcing-p5-selftest.mjs` exits 0; phase 5 Done.
Do not: auto-shortlist a flagged liquid or electronic.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 6 - Trial modes on Pulse

```text
Do KK brain/new-item-sourcing phase 6. SOLO.

Read: README + PHASES phase 6; brain-ebay-pulse/index.ts; the math and policy modules; plan 05 brainLog if present; plan 09 kill switch if present.

Do: If brain-ebay-pulse has uncommitted edits from another plan, stop and say so. Add admin modes trial_preview, trial_save, and trial_reject. Preview returns math and flags only. Save inserts a candidate and a decision row with lever trial_sku. Reject sets status rejected and keeps the row. Fail closed when the kill switch cannot be read. No outbound HTTP.

Exit when: `node scripts/brain/19-new-item-sourcing-p6-selftest.mjs` exits 0; phase 6 Done.
Do not: deploy; call 1688, Apify, or eBay.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 7 - Find supplier alts button

```text
Do KK brain/new-item-sourcing phase 7.

Read: README + PHASES phase 7; pages/admin/brain.html; the mode names from phase 6.

Do: Add js/admin/brainSourcing.js and one sourcing section on brain.html. Fields: working name, source, demand note, unit CNY, seller freight, grams, fees, ads, channel. Submit calls trial_preview, then trial_save or trial_reject. Escape text. No fetch except the pulse function.

Exit when: node --check passes; brain.html contains the section; phase 7 Done.
Do not: call a supplier; edit adminNav.js.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Parcel trial-slot helper

```text
Do KK brain/new-item-sourcing phase 8.

Read: README + PHASES phase 8; brainTrialMath.ts; brainTrialPolicy.ts; plan 13 README for the proposal words it uses.

Do: Add supabase/functions/_shared/brainTrialSlot.ts. From shortlisted rows, return at most 4 SKUs totaling at most about $50, with landed fields the parcel proposal can attach. Refuse an over-cap set. Do not write an order.

Exit when: `node scripts/brain/19-new-item-sourcing-p8-selftest.mjs` exits 0; phase 8 Done.
Do not: edit parcelPlanMath.js; purchase anything.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Apply trial table (GATED)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/new-item-sourcing phase 9. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 9; the phase 4 migration.

Do: Apply brain_trial_candidates. Confirm RLS and that anon has no grant.

Exit when: the table exists; phase 9 Done.
Do not: save a candidate; deploy; print secrets.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 9 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Redeploy Pulse modes (GATED)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/new-item-sourcing phase 10. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 10.

Do: Redeploy brain-ebay-pulse only. Confirm unauthenticated POST returns 401. Confirm the deployed function count did not rise.

Exit when: 401 is confirmed and the count is unchanged; phase 10 Done.
Do not: create a brain-sourcing function; call a supplier.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Dry smoke one candidate (GATED)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/new-item-sourcing phase 11. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 11.

Do: Paste one quote (real or fictional). Preview, save, then reject. Record the candidate id and decision id in the README. Confirm status rejected and that no payment ran.

Exit when: both ids are in the README; phase 11 Done.
Do not: pay a supplier; scrape; enable Baestao MCP.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Sourcing runbook

```text
Do KK brain/new-item-sourcing phase 12.

Read: README + PHASES phase 12; docs/ops/brain-research-ban-risk.md.

Do: Write docs/ops/brain-trial-sourcing.md covering the button, math, hard nos, the $50 slot, and MCP still off. Link it from the README.

Exit when: the file exists and the README links it; phase 12 Done.
Do not: change runtime code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/new-item-sourcing phase 13. SOLO.

Read: README + PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done. Set Status Done (date) on this README, the top plans index, the brain index, and the roadmap row.

Exit when: those four say Done; phase 13 Done.
Do not: place a supplier order.
Then stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/19-new-item-sourcing -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
