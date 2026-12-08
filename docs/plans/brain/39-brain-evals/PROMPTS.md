# KK Brain evals — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-evals phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/39-brain-evals-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/brain-evals phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (plan 39); docs/plans/brain/04-safe-acts/README.md (false-positive SKUs) and EVIDENCE.md; supabase/functions/_shared/brainPulseSensors.ts (sensorStockSync); confirm brain_decisions, brain_settings, brain_act_log, and brain_notifications are named in plans 05 and 09.

Do: If 05, 07, or 09 is not Done, or brain_decisions or brain_settings is missing, stop and leave this plan Not started. Otherwise mark this plan and the indexes and roadmap row Active. Under Phase 1 findings record the tables, the five false positives (KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B), the four real SKUs (KK-0002, KK-0006, KK-0010, KK-0059), and the function count. This plan adds no function.

Exit when: findings are in the README; indexes are Active; phase 1 is Done.
Do not: change sensors; call eBay; enable an act flag; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Golden case list

```text
Do KK brain/brain-evals phase 2.

Read: README findings; plan 04 README rows for those SKUs; PHASES phase 2.

Do: Write GOLDEN-CASES.md and GOLDEN.json in this folder. expected_actionable false: KK-0012, KK-0035, KK-0059B, KK-0017B, KK-0016B, and do-not-list KK-0025, KK-0034, KK-0034B, KK-0054, KK-0033. expected_actionable true and prefix stock-over-live: KK-0002, KK-0006, KK-0010, KK-0059. Each JSON row has sku, frozen sellable, ebay qty, listing status, and do_not_list. Use the plan 04 facts (ended listings and virtual packs are not actionable; the four real rows are). Do not query live eBay.

Exit when: both files exist and the five false positives are false; phase 2 is Done.
Do not: treat today's live stock as the fixture; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Cases table SQL

```text
Do KK brain/brain-evals phase 3.

Read: GOLDEN.json; supabase/migrations/20261117_brain_act_log.sql; PHASES phase 3.

Do: Add one migration creating public.brain_golden_cases and seeding every JSON row. Columns: id, slug, sensor, sku, expected_actionable, expected_item_prefix, frozen_input jsonb, notes. RLS on. Admin select via COALESCE(public.is_admin(), false). Service role all. Revoke anon and public. Grant authenticated SELECT only.

Exit when: the seed count matches GOLDEN.json; phase 3 is Done.
Do not: apply it; grant anon; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Eval runs table SQL

```text
Do KK brain/brain-evals phase 4.

Read: 20261117_brain_act_log.sql; PHASES phase 4.

Do: Add one migration creating public.brain_eval_runs: id, started_at, kind text check in (golden, quality, preflight), act_type text, passed boolean, result jsonb. Same RLS shape as the act log. Do not seed a row with passed true for price, ads, listing, bundle, or raise.

Exit when: the file has that check and no passing seed; phase 4 is Done.
Do not: apply it; insert a passing preflight; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Quality and false-positive views

```text
Do KK brain/brain-evals phase 5.

Read: PHASES phase 5; brain_decisions and brain_notifications column names from plans 05 and 03.

Do: Add one migration creating security invoker views v_brain_decision_quality (counts by status proposed, approved, acted, reverted, inconclusive, dismissed, failed, expired from brain_decisions, excluding is_test rows) and v_brain_sensor_false_positives (stock_sync rows whose sku is a golden case with expected_actionable false). Revoke anon and public. Grant authenticated SELECT only.

Exit when: both views are in the file; phase 5 is Done.
Do not: apply it; edit brain_decisions; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Replay script

```text
Do KK brain/brain-evals phase 6.

Read: GOLDEN.json; PHASES phase 6; plan 04 sensor rule (sellable below known eBay qty, active listing, not do-not-list).

Do: Add scripts/brain/eval-replay.mjs. Read GOLDEN.json only. Mark actionable only when frozen sellable is below a known ebay qty, listing status is active, and do_not_list is false. Exit 0 only when every row matches expected_actionable. No network and no database.

Exit when: node scripts/brain/eval-replay.mjs exits 0; phase 6 is Done.
Do not: call eBay; change a fixture to force a pass; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Local replay note

```text
Do KK brain/brain-evals phase 7.

Read: PHASES phase 7; the script output.

Do: Re-run node scripts/brain/eval-replay.mjs. Write LOCAL-REPLAY.md with the command, exit code, and counts: 5 false positives, 4 real SKUs, 5 do-not-list.

Exit when: the file quotes exit 0 and those counts; phase 7 is Done.
Do not: deploy; edit the fixture; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Preflight gate

```text
Do KK brain/brain-evals phase 8. SOLO.

Read: brain-safe-act/index.ts settings path; PHASES phase 8; the runs migration.

Do: On settings_update, refuse enabling any act type other than ebay_qty_lower unless the newest brain_eval_runs row for that act_type has kind preflight and passed true. Refusal code preflight_required. Do not change the ebay_qty_lower seed. If the runs lookup errors, refuse (fail closed). Document the code in the README.

Exit when: `node scripts/brain/39-brain-evals-p8-selftest.mjs` exits 0 and preflight_required is in the README; phase 8 is Done.
Do not: deploy; enable a new act type; edit brain-ebay-pulse; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 9 - Weekly eval mode

```text
Do KK brain/brain-evals phase 9. SOLO.

Read: brain-ebay-pulse/index.ts; PHASES phase 9; the quality view SQL.

Do: Add mode eval_weekly with the same admin or cron auth as the other modes. Read v_brain_decision_quality. Insert one brain_notifications row theme eval and one decision lever eval_weekly, status proposed, usage_class light. Comment that there is no new cron and a weekly Smojo task calls this mode. Do not add a function folder.

Exit when: `node scripts/brain/39-brain-evals-p9-selftest.mjs` exits 0; phase 9 is Done.
Do not: schedule cron; deploy; call a model; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 10 - Advisor contract

```text
Do KK brain/brain-evals phase 10.

Read: PHASES phase 10; plan 18 README (do not edit its files).

Do: Add supabase/functions/_shared/brainEvalReport.ts that shapes the latest eval bell plus the quality counts for a caller. Write ADVISOR-CONTRACT.md: plan 18 includes that row on the weekly digest and does not recompute it. Do not edit brainAdvisorInputs.ts.

Exit when: `node scripts/brain/39-brain-evals-p10-selftest.mjs` exits 0 on the helper and the contract file exists; phase 10 is Done.
Do not: deploy; edit plan 18; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

Pure module under test: zero Deno, zero URL imports, zero node: imports. Do not import an edge file that uses Deno.
```

## Phase 11 - Apply SQL (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/brain-evals phase 11. SOLO.
Auto runs this with Justin's go.

Read: the three migrations from phases 3, 4, and 5.

Do: Apply them. Confirm RLS, anon has no grant, and no act flag changed. Confirm no new function.

Exit when: tables and views are live and flags are unchanged; phase 11 is Done.
Do not: deploy; insert a passing preflight; call eBay.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 12 - Live preflight evidence (GATED: owner go)

```text
Auto-run-gated: on — owner standing go 2026-12-07. Smojo runs this locally. SOLO.

Do KK brain/brain-evals phase 12. SOLO.
Auto runs this with Justin's go.

Read: PHASES phase 12; LOCAL-REPLAY.md.

Do: Deploy brain-safe-act and brain-ebay-pulse. Call settings_update to enable a fake act type and record preflight_required. Confirm ebay_qty_lower is unchanged. Run eval_weekly once. Write EVIDENCE.md with the refusal code, the unchanged flag, and the eval bell id. Re-run the local replay and note exit 0.

Exit when: evidence shows the refusal, the unchanged flag, and one eval bell; phase 12 is Done.
Do not: leave a new act type enabled; call eBay; print secrets.
Stop.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.

Then stop.
```

## Phase 13 - Runbook

```text
Do KK brain/brain-evals phase 13.

Read: EVIDENCE.md; ADVISOR-CONTRACT.md; GOLDEN-CASES.md; README.

Do: Write RUNBOOK.md. How to add a golden case, the replay command, what preflight_required means, and the weekly Smojo task text that calls mode eval_weekly. Link it from the README. No new cron.

Exit when: RUNBOOK.md exists and links the evidence; phase 13 is Done.
Do not: enable an act type; schedule a cron; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/brain-evals phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done, including gated 11 and 12. Set Status Done (date) on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four statuses say Done (date); phase 14 is Done.
Do not: mark Done with phase 12 open; turn an act flag on; start another plan's code.
Stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/39-brain-evals -Phase 14 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
