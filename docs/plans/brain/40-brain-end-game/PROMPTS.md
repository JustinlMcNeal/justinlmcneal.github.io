# KK Brain end game — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-end-game phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main, no DELETE of `brain_decisions`, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, schedule cron, or retire a job. A gated block may, and only with the local CLI in that block, after Justin's go in that chat. Standing go does not cover phases 10-13. This plan adds no theme, no migration, and no self-test file. Do not edit `PulseItem` or `THEME_LEVERS`.

Plan 24 means all channels accepted. It is not this close. Do not build a capability this audit finds missing.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/brain-end-game phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (the 100% table and the plan map through 40); the README status lines of plans 20, 24, and 25 through 39.

Do: Promote only when plan 20 Status starts with Done, plan 24 is Done or that README contains skipped by owner and a date, and each of 25-39 is Done or that README contains dropped by owner, his words, and a date. If any plan is still Not started and has no drop note, stop and leave this plan Not started. Silence is not a drop. Do not write the drop. List each status under Phase 1 findings. Count functions. Record that this plan writes no SQL, claims no prefix (20270225 is plan 38, 20270226 is plan 39, 20270227 stays unclaimed), and adds no PulseItem theme. Do not call plan 24 the final close. Mark the indexes and roadmap row Active only when the condition holds. Set Auto-chain on and leave Auto-run-gated off.

Exit when: the findings list every plan; indexes are Active only if the condition holds; phase 1 is Done.
Do not: waive a plan yourself; edit pod code; mark Brain complete; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.

On promote set **Auto-chain:** on and leave **Auto-run-gated:** off. Do not reserve a migration prefix. Do not edit PulseItem or THEME_LEVERS.
```

## Phase 2 - Capability audit skeleton

```text
Do KK brain/brain-end-game phase 2.

Read: ENDGAME.md "What 100% done means" and the plan map; PHASES phase 2.

Do: Write AUDIT.md in this folder. One row for Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, and Governs itself. One row per pod 21, 22, and 23. One row per plan 25 through 39. Leave the proof column empty.

Exit when: those rows exist and the proof column is empty; phase 2 is Done.
Do not: run live queries; change a plan status; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Wishlist map

```text
Do KK brain/brain-end-game phase 3.

Read: VISION.md, AUTONOMY.md, FUTURE.md, DASHBOARD-BRAINSTORM.md, MARKETING-CONTEXT.md (section headings); PHASES phase 3; ENDGAME plan map.

Do: Write WISHLIST.md. Each source section maps to a plan number or an explicit deferral. Status column stays blank for phase 4. Etsy is Dropped because CHANNELS bans it. The expenses page rework is Deferred to the roadmap Later list, not a brain plan. Baestao MCP maps to plan 31. Do not invent a plan number above 40.

Exit when: every source section has a plan or a deferral; phase 3 is Done.
Do not: rewrite the foundation files; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Fill statuses

```text
Do KK brain/brain-end-game phase 4. SOLO.

Read: AUDIT.md; WISHLIST.md; Phase 1 findings; PHASES phase 4.

Do: Read-only. Set every row to Done, Dropped, or Deferred and write the reason. A drop quotes the owner and the date. A missing capability stays a named gap. Do not build the gap.

Exit when: every row has a status and a reason; phase 4 is Done.
Do not: INSERT or UPDATE live data; start a feature; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Window start

```text
Do KK brain/brain-end-game phase 5. SOLO.

Read: README heading "Window start"; PHASES phase 5.

Do: Write today's ISO date under Window start. Do not backdate it. That date starts the 30-day clock for phase 13.

Exit when: the README has Window start and a parseable date; phase 5 is Done.
Do not: flip the kill switch; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Evidence query pack

```text
Do KK brain/brain-end-game phase 6.

Read: README Window start; brain_decisions and brain_act_log columns from plans 05 and 04; PHASES phase 6.

Do: Write EVIDENCE-QUERIES.md. One SELECT, no INSERT, UPDATE, or DELETE. Marketplace act rows in the window that lack a decision id or an act-log row. Skip rows where brain_decisions.is_test is true. State the window end date as start plus 30 days. Do not run the SQL on live in this phase. Do not DELETE brain_decisions.

Exit when: the file has the SQL and the end date; phase 6 is Done.
Do not: call a marketplace; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Retirement list

```text
Do KK brain/brain-end-game phase 7.

Read: plan 09 security notes; scripts/supabase cron file names; supabase/config.toml function headers; plan 02 README; PHASES phase 7.

Do: Write RETIRE.md. List cron names, function folder names, secret names only, and parked plans including plan 02. Recommend keep or retire for each. A retire row includes the exact command to run later, or the words needs owner command. For a cron retire, the command is brain-exec-sql.mjs --query selecting cron.unschedule for that jobid only. No secret values. Run no unschedule and no delete in this phase. Do not DELETE brain_decisions.

Exit when: each candidate has keep or retire; phase 7 is Done.
Do not: unschedule; delete a function; print a secret; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Security re-audit

```text
Do KK brain/brain-end-game phase 8.

Read: plan 09 SECURITY-AUDIT.md if it exists; PHASES phase 8; supabase/config.toml brain and send-push blocks.

Do: Write SECURITY-REAUDIT.md. For every brain_ table and brain function, note RLS, grants, verify_jwt, and in-code auth. Record that run-migration, run-migration-inventory, and db-check were deleted on 2026-12-05. Record send-push-notification auth as plan 11 left it. No secret values.

Exit when: the file names each brain table and function; phase 8 is Done.
Do not: change grants; deploy; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Phone handbook

```text
Do KK brain/brain-end-game phase 9.

Read: AUDIT.md; plan 38 README (away mode and needs-me); plan 37 README (coverage vs bank); FISCAL.md; PHASES phase 9.

Do: Write HANDBOOK.md a phone can use. Headings: what needs me, kill switch, away mode, gates $100 / $150 / $200, tools are not in the profit number, what stays human (end listing, spend, gate raises). Link the audit. No step that requires a desktop-only control for an approval.

Exit when: those headings exist and the audit is linked; phase 9 is Done.
Do not: change code; do another phase.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Kill-switch drill (GATED: owner go)

```text
Do KK brain/brain-end-game phase 10. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover a live kill-switch drill.

Read: PHASES phase 10; scripts/brain/brain-killswitch-drill.mjs.

Do:
1. Read acts_enabled from brain_settings id 1. If it is already false, mark Blocked (kill switch already off) with no -Chain and do not run the drill.
2. Run `node scripts/brain/brain-killswitch-drill.mjs`. It sets acts_enabled false with is_test true, requires brain-safe-act preview to refuse kill_switch_off, and restores acts_enabled true. Record that JSON in EVIDENCE.md.
3. End with acts_enabled true. Do not DELETE brain_decisions. Do not call a marketplace write.

Exit when: EVIDENCE.md shows refuse-while-off and acts_enabled true; phase 10 is Done.
Do not: leave the switch off; invent an actuator; send email or push; deploy.
On hard failure: restore acts_enabled if it is still off, then `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Restore drill (GATED: owner go)

```text
Do KK brain/brain-end-game phase 11. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover the restore drill.

Read: PHASES phase 11; scripts/brain/brain-backup-restore-drill.mjs; EVIDENCE.md from phase 10.

Do: Confirm acts_enabled is true. If it is false, Blocked with no -Chain. Run `node scripts/brain/brain-backup-restore-drill.mjs --json`. The script restores public.brain_* tables inside a transaction and always rolls back. Record pre counts, the rollback, and post-rollback live counts in EVIDENCE.md. Live counts must match the pre-drill counts. Do not replace orders or products. Do not DELETE brain_decisions.

Exit when: EVIDENCE.md records the match; phase 11 is Done.
Do not: commit a dump; print credentials; deploy.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 11 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 11 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 12 - Usage drill (GATED: owner go)

```text
Do KK brain/brain-end-game phase 12. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover a live settings change.

Read: PHASES phase 12; USAGE.md; plan 09 settings_update contract (is_test true, decision before write).

Do:
1. Read the current usage_week_pct, including null: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-settings-check.sql --split`. A query error stops the phase. It is not "heavy skipped".
2. Set it above 70 with settings_update `{ mode: "settings_update", usage_week_pct: <n>, is_test: true }`. Show from the governor rules that heavy work would skip and a light check would still run. Do not start Advisor or any other heavy job.
3. Restore the prior usage_week_pct, including null, in the same visit, with is_test true.
Record the skip rule and the restored number in EVIDENCE.md. Do not DELETE brain_decisions.

Exit when: the skip rule and the restored number are in evidence; phase 12 is Done.
Do not: leave the test number in place; start a heavy digest; deploy; invoke pulse.
On hard failure: restore usage_week_pct if you changed it, then `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 12 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 12 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 13 - Owner sign-off (GATED, time-gated)

```text
Do KK brain/brain-end-game phase 13. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover the acceptance sentence or a retire.
Time gate: do not mark Done until the calendar date is at least 30 days after the Window start ISO date in this README.

Read: EVIDENCE-QUERIES.md; RETIRE.md; README Window start.

Do:
1. If the date rule is not met, stop and leave the phase Not started. Do not backdate Window start.
2. Run the SELECT from EVIDENCE-QUERIES.md with `node scripts/supabase/brain-exec-sql.mjs --query "..."`. Do not pass the markdown file to --file. The SELECT skips is_test rows and contains no INSERT, UPDATE, or DELETE. If the command errors, stop. That is not zero unaudited writes. If any row is unaudited, stop and list it.
3. Paste the result into EVIDENCE.md.
4. Retire only a row Justin names in this chat whose command phase 7 already wrote. If he names none, write "none". A row that says needs owner command and still has no command is not run. Do not unschedule every cron.job. Do not DELETE brain_decisions.
5. Copy his sentence Brain complete and the date into this README. He has to say it. Do not set index Status to Done in this phase.

Exit when: window start plus 30 days has passed; the query result is clean and pasted; the README contains Brain complete and a date; phase 13 is Done.
Do not: sign on his behalf; ignore a stray write; build a missing capability; deploy; invoke pulse.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 13 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 13 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/brain-end-game phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done, including the acceptance sentence, and no plan among 25-39 is still Not started (Done, or dropped by owner with his words and a date). Set Status Done (date) and the words Brain complete on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four say Done (date) and Brain complete; phase 14 is Done.
Do not: mark complete while a plan 25-39 is still Not started; add phases; start another plan's code; reserve a migration prefix.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/40-brain-end-game -Phase 14 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
