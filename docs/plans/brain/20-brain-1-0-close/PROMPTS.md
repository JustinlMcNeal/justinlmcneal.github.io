# KK Brain 1.0 close — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-1-0-close phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). This plan adds no module, no self-test, no migration, and no theme. Workers do not apply SQL, deploy, or schedule cron. A gated block may change `brain_settings` only through the commands in that block, and only after owner go. Do not edit `PulseItem` or `THEME_LEVERS`.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/brain-1-0-close phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME.md "100% done" table and the plan map rows 05-20; each plan README under docs/plans/brain/05 through 19 (status line only); plan 02, plan 11, and plan 18 status lines; confirm _shared/brainLog.ts and brain_settings exist.

Do: If any plan 05-19 does not start with Done, and this README has no written owner waiver naming that plan, stop and stay Not started. If brainLog.ts or brain_settings is missing, stop and stay Not started. Do not recreate them and do not write a waiver. If the gate passes, mark this plan Active on its README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain on and leave Auto-run-gated off. Map each capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself) to the plan that proves it. Record plan 02 from plan 11's README, and plan 18's trigger line. Record that this plan writes no SQL file and claims no migration prefix.

Exit when: the findings list is in the README; phase 1 Done only if Active was legitimate.
Do not: mark later phases Done; call a marketplace; waive a plan; add a theme, module, or migration.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Audit skeleton

```text
Do KK brain/brain-1-0-close phase 2.

Read: README findings + PHASES phase 2; ENDGAME 100% table.

Do: Create docs/ops/brain-1-0-audit.md with seven capability rows and a proof column that names the live check. Include fail-closed do-not-list (ebay_do_not_list === false; empty-on-error is not clear) and settled profit (finance_status complete and estimated_no_ad_fee). Leave result cells empty.

Exit when: all seven rows exist; phase 2 Done.
Do not: query production yet.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Read-only capability evidence

```text
Do KK brain/brain-1-0-close phase 3. SOLO.

Read: README + PHASES phase 3; the audit file; PROFIT-SOT.md; _shared/ebayDoNotList.ts (empty set on lookup error).

Do: SELECT only. Fill each capability row with a live result or an explicit gap: decision rows, score rows, an experiment outcome cited through canonicalLever and windowFor (do not hardcode day counts), a site notification theme that already exists, Orders-page profit versus $100, $150, and $200 using finance_status complete and estimated_no_ad_fee only, act-log rows for marketplace writes, kill-switch settings present. A query error is a gap. An empty do-not-list helper result is not clearance. No marketplace APIs.

Exit when: all seven rows have a result or a gap; phase 3 Done.
Do not: INSERT or UPDATE; print secrets; treat an error as zero.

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

Do: Write docs/ops/brain-1-0-sweep.md with cron names, function folder names, config.toml names, and secret names only. Delete nothing. If a read-only functions list fails, write the error as a gap. Do not write a zero count for a failed read. Do not edit the audit file (phase 3 owns it in this wave).

Exit when: the sweep file exists and contains no secret value; phase 5 Done.
Do not: delete a function, cron, or secret; print a secret value.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Parked plan 02 check

```text
Do KK brain/brain-1-0-close phase 6.

Read: plan 02 README status; plan 11 README for how it left plan 02. Phase 3 must already be Done (same audit file).

Do: Add one sentence to the audit file: plan 02 is Done, or still Parked, with the pointer plan 11 wrote.

Exit when: that sentence is in the audit file; phase 6 Done.
Do not: turn email delivery back on; edit plan 02 code.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Daily weekly monthly runbook

```text
Do KK brain/brain-1-0-close phase 7.

Read: README + PHASES phase 7; the audit file; plan 18 README schedule line; USAGE.md light versus heavy.

Do: Write docs/ops/brain-1-0-runbook.md with daily light checks (stock, do-not-list, bell), the weekly Advisor task copied from plan 18's README, and a monthly pass (function cap, do-not-list list, usage). If plan 18 has no published digest yet, say so as a gap in the weekly section. Do not add a cron. Do not treat a missing ops file as a pass.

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
Do KK brain/brain-1-0-close phase 9. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover a live settings change.

Read: README + PHASES phase 9; docs/plans/brain/09-trust-and-seatbelts/PROMPTS.md phase 11 kill-switch steps (settings_update and preview refusal only); docs/plans/brain/09-trust-and-seatbelts/RUNBOOK.md settings_update contract; scripts/supabase/brain-settings-check.sql.

Do:
1. `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-check.sql --split` and record the current acts_enabled. A query error stops the phase. It is not "off" and not "on".
2. Follow plan 09's kill-switch drill only: settings_update `{ mode: "settings_update", acts_enabled: false, is_test: true }`, then prove brain-safe-act preview refuses kill_switch_off with zero marketplace calls.
3. Restore the prior acts_enabled with settings_update and is_test true in the same visit. Record before, the refusal, and the restored value in this README.
Do not: leave the switch off; call a marketplace; deploy; invoke pulse; schedule a cron; raw-UPDATE brain_settings.

Exit when: the README shows the switch is back to its prior value; phase 9 Done.
On hard failure: restore acts_enabled if you changed it, then `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 9 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 10 - Restore drill (GATED)

```text
Do KK brain/brain-1-0-close phase 10. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover this drill.

Read: README + PHASES phase 10; docs/plans/brain/09-trust-and-seatbelts/RESTORE-DRILL.sql; scripts/brain/brain-backup-restore-drill.mjs.

Do: Run `node scripts/brain/brain-backup-restore-drill.mjs`. Record the rolled-back restore and that live brain_* counts match the pre-drill read. A changed live count, or a script error, is not a pass. Dumps stay outside git.

Exit when: the README records the drill and the match; phase 10 Done.
Do not: restore over live orders or products; commit a dump; deploy.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Usage governor drill (GATED)

```text
Do KK brain/brain-1-0-close phase 11. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover a live settings change.

Read: README + PHASES phase 11; USAGE.md; plan 09 isHeavyAllowed (heavy skips at null, unreadable, or >= 70; light stays allowed).

Do: Read the current usage_week_pct (include null). Set it above 70 with settings_update `{ mode: "settings_update", usage_week_pct: <n>, is_test: true }`. Show from the governor rules that heavy work would skip and a light check would still run. Do not start Advisor or any other heavy job. Restore the prior usage_week_pct, including null, in the same visit. Record the skip rule and the restored number in this README. A failed read is not "heavy skipped".

Exit when: the README records the skip and the restored number; phase 11 Done.
Do not: leave the test number; start a heavy digest; deploy; invoke pulse.
On hard failure: restore usage_week_pct if you changed it, then `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Owner sign-off (GATED, time-gated)

```text
Do KK brain/brain-1-0-close phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover the acceptance sentence.
Time gate: do not mark Done until the calendar date is at least 30 days after the Window start ISO date in this README.

Read: README Window start + PHASES phase 12; the audit file.

Do: Write docs/ops/brain-1-0-window.sql as SELECT only (no INSERT, UPDATE, or DELETE). It lists brain_act_log rows with status applied whose created_at falls in the window and whose decision_id is null or points at a missing decision. Join brain_decisions and drop rows where is_test is true (the drills). Settings decisions are not act-log rows; do not require every acted decision to have an act row. Run `node scripts/supabase/brain-exec-sql.mjs --file docs/ops/brain-1-0-window.sql`. Paste the result into the README. If the command errors, stop. That is not zero unaudited writes. If any row is unaudited, stop and list it. When the command succeeds and returns no unaudited row, copy Justin's sentence Brain 1.0 accepted into this README. He has to say it.

Exit when: 30 days have elapsed, the query result is clean and pasted, and the README contains Brain 1.0 accepted; phase 12 Done.
Do not: sign for him; treat an error as a clean window; deploy; invoke pulse; schedule cron; DELETE brain_decisions.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/brain-1-0-close phase 13. SOLO.

Read: README + PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done, including the acceptance sentence and restored drill values. Set Status Done (YYYY-MM-DD) and Brain 1.0 accepted on this README, the top plans index, the brain index, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four say Done and Brain 1.0 accepted; phase 13 Done.
Do not: open plan 21's code; leave a 05-19 plan looking Active.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/20-brain-1-0-close -Phase 13 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
