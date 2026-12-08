# KK Brain 1.0 close — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-1-0-close phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, or schedule cron. A gated block may, and only with the local CLI in that block. Pure modules: zero Deno imports, zero `https://` imports, zero `node:` imports. Never put a `node:` import under `supabase/functions/`. Prove behavior with `node scripts/brain/20-brain-1-0-close-pN-selftest.mjs`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/brain-1-0-close phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME.md "100% done" table and the plan map rows 05-20; each plan README under docs/plans/brain/05 through 19 (status line only); plan 02 and plan 18 status lines.

Do: List every plan 05-19 as Done or not. If any is not Done and this README has no written owner waiver naming it, stop and stay Not started. If all are Done or waived, mark this plan Active on its README and the brain index row. Map each capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself) to the plan that proves it. Note plan 02 and whether plan 18's trigger is a Smojo task or a cron.

Exit when: the findings list is in the README; phase 1 Done only if Active was legitimate.
Do not: mark later phases Done; call a marketplace; waive a plan yourself.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated** unchanged. If the README lists a reserved migration prefix, confirm it is unused before writing SQL.
```

## Phase 2 - Audit skeleton

```text
Do KK brain/brain-1-0-close phase 2.

Read: README findings + PHASES phase 2; ENDGAME 100% table.

Do: Create docs/ops/brain-1-0-audit.md with seven capability rows and a proof column that names the live check. Leave result cells empty.

Exit when: all seven rows exist; phase 2 Done.
Do not: query production yet.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Read-only capability evidence

```text
Do KK brain/brain-1-0-close phase 3. SOLO.

Read: README + PHASES phase 3; the audit file; PROFIT-SOT.md.

Do: SELECT only. Fill each capability row with a live result or an explicit gap: decision rows, score rows, an experiment outcome, a site notification theme, Orders-page profit versus $100, $150, and $200, act-log rows for marketplace writes, kill-switch settings present. No marketplace APIs.

Exit when: all seven rows have a result or a gap; phase 3 Done.
Do not: INSERT or UPDATE; print secrets.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Window start

```text
Do KK brain/brain-1-0-close phase 4. SOLO.

Read: README + PHASES phase 4.

Do: Write a "Window start" line in this README with today's ISO date. That clock is what phase 12 waits on.

Exit when: the README has a parseable Window start date; phase 4 Done.
Do not: backdate it; change brain_settings.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Orphan sweep

```text
Do KK brain/brain-1-0-close phase 5.

Read: README + PHASES phase 5; supabase/config.toml function entries; supabase/functions directory names; scripts/supabase cron scripts; plan 02 and plan 04 evidence notes about the 100-function cap.

Do: Write docs/ops/brain-1-0-sweep.md with cron names, function folder names, config.toml names, and secret names only. Delete nothing. If a read-only functions list is available, paste counts, not tokens. Do not edit the audit file (phase 3 owns it in this wave).

Exit when: the sweep file exists and contains no secret value; phase 5 Done.
Do not: delete a function, cron, or secret.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Parked plan 02 check

```text
Do KK brain/brain-1-0-close phase 6.

Read: plan 02 README status; plan 11 README for how it left plan 02.

Do: Add one sentence to the audit file: plan 02 is Done, or still Parked, with the pointer plan 11 wrote.

Exit when: that sentence is in the audit file; phase 6 Done.
Do not: turn email delivery back on; edit plan 02 code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Daily weekly monthly runbook

```text
Do KK brain/brain-1-0-close phase 7.

Read: README + PHASES phase 7; the audit file; plan 18 task text if docs/ops/brain-advisor.md exists; USAGE.md light versus heavy.

Do: Write docs/ops/brain-1-0-runbook.md with daily light checks (stock, do-not-list, bell), the weekly Advisor task, and a monthly pass (function cap, do-not-list list, usage). Do not add a cron.

Exit when: the file has daily, weekly, and monthly sections; phase 7 Done.
Do not: schedule a job.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Handoff

```text
Do KK brain/brain-1-0-close phase 8.

Read: README + PHASES phase 8; ENDGAME rows 21-23; the runbook.

Do: Write docs/ops/brain-1-0-handoff.md. State what 1.0 covers (eBay and the KK site), what stays human (end listing, spend, gate raises, do-not-list, backorder on marketplaces), and that Amazon, social, and TikTok wait on their gates. Link the audit and the runbook.

Exit when: the file links both docs; phase 8 Done.
Do not: start plan 21.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Kill-switch drill (GATED)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/brain-1-0-close phase 9. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 9; plan 09 settings for acts_enabled.

Do: Read the current acts_enabled value. Turn it off. Prove a marketplace write path refuses. Restore the prior value. Record before, the refusal, and the restored value in the README.

Exit when: the README shows the switch is back to its prior value; phase 9 Done.
Do not: leave it off; perform a marketplace write.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 9 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Restore drill (GATED)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/brain-1-0-close phase 10. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 10; plan 09 restore-drill notes.

Do: Rerun that brain-table restore drill. Record what was restored and a check that production settings match the pre-drill read.

Exit when: the README records the drill and the match; phase 10 Done.
Do not: restore over live orders or products.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 11 - Usage governor drill (GATED)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/brain-1-0-close phase 11. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 11; USAGE.md; the manual usage field from plan 09.

Do: Read the current weekly usage number. Set it above about 70%. Show that a heavy path (Advisor) would skip and a light path (stock or do-not-list check) would still run. Restore the prior number.

Exit when: the README records the skip and the restored number; phase 11 Done.
Do not: leave the test number; start a heavy digest.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 12 - Owner sign-off (GATED, time-gated)

```text
Auto-run-gated: off. Owner go for this phase in this chat before any command. Standing go does not cover this phase. SOLO.

Do KK brain/brain-1-0-close phase 12. SOLO.
Run by Auto with owner go. Workers do not run this phase.
Time gate: do not mark Done until the calendar date is at least 30 days after the Window start ISO date in this README.

Read: README Window start + PHASES phase 12; the audit file.

Do: Query marketplace writes in the window. Every one needs a decision row and an act-log row. Paste the result into the README. If any write is unaudited, stop and list it. When the window is clean, copy Justin's sentence Brain 1.0 accepted into this README. He has to say it; do not invent it.

Exit when: 30 days have elapsed, the query result is clean and pasted, and the README contains Brain 1.0 accepted; phase 12 Done.
Do not: sign for him; ignore an unaudited write.

Local CLI, exact commands:
- Apply SQL: `node scripts/supabase/brain-exec-sql.mjs --file <migration>`. Never `supabase db push`.
- RLS: `node scripts/supabase/brain-exec-sql.mjs --audit-rls <table>` and require the output to contain RLS_AUDIT_PASSED.
- Rollback proof: `node scripts/supabase/brain-exec-sql.mjs --file <sql> --expect-error <exception_token>`.
- Deploy: `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- Pulse: `node scripts/supabase/invoke-brain-pulse.mjs --mode <mode>`. Live modes today are preview, send, and store. Keep them. Branch a new mode before runAllSensors when it must not scan. Dry and preview write zero rows when that is the contract.
- Cron: the scheduler `--print` redacts secrets. The job body includes `timeout_milliseconds := 60000`.
- Smoke rows: payload.is_test true and a dedupe_key prefix `test:`. Do not DELETE brain_decisions.

On hard failure: run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.
Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/brain-1-0-close phase 13. SOLO.

Read: README + PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done, including the acceptance sentence. Set Status Done (date) and Brain 1.0 accepted on this README, the top plans index, the brain index, and the roadmap row.

Exit when: those four say Done and Brain 1.0 accepted; phase 13 Done.
Do not: open plan 21's code; leave a 05-19 plan looking Active.
Then stop.

Also set **Auto-chain:** off on this plan README. Leave Auto-run-gated unchanged.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```
