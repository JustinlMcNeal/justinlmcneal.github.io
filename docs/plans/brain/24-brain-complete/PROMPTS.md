# Brain 2.0 (all channels accepted) — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-complete phase N`.

Hard rules for every block: no marketplace write, no spend, no customer email or push, no secrets (`.env`, `bots.json`, tokens, passwords), no `supabase db push`, no `supabase functions download` in the repo root, no push to main from a worker, and no Deno requirement (it is not installed). Workers do not apply SQL, deploy, schedule cron, or retire a job. A gated block may, and only with the local CLI in that block, after Justin's go in that chat. This plan adds no theme, no migration, and no self-test file.

---

## Phase 1 - Promote + findings

```text
Do KK brain/brain-complete phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/ENDGAME.md (100% done table and the plan map row for 24); READMEs for plans 20, 21, 22, 23, 02-ebay-pulse, and 11-push-and-chat (status lines and any "skipped by owner" sentence); docs/plans/brain/09-trust-and-seatbelts/README.md status line; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: If plan 20 Status does not start with Done, stop and leave this plan Not started. If any of 21, 22, or 23 is not Done and that README lacks the words "skipped by owner" plus a date, stop and leave Not started. Silence is not a skip. Otherwise mark this plan, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row Active. Set Auto-chain on and leave Auto-run-gated off. List each pod status in this README. Record that plan 09 is Done and that the drill commands are node scripts/brain/brain-killswitch-drill.mjs and node scripts/brain/brain-backup-restore-drill.mjs --json. Record that this plan reserves no migration prefix and adds no PulseItem theme. Do not write Brain 2.0 (all channels accepted).

Exit when: the status list and the pass are in the README; indexes are Active; phase 1 Done.
Do not: edit pod function code; mark a pod Done from here; reserve a 202702xx prefix.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 1 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Pod acceptance matrix

```text
Do KK brain/brain-complete phase 2.

Read: README findings + ENDGAME.md 100% done table + PHASES phase 2; plan 20's evidence note if it has one.

Do: Write ACCEPTANCE.md. One row per capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself) citing the plan that proved it. One row per pod 20, 21, 22, 23. A skip quotes the owner's sentence and the date from that pod README. Cite plan 20 for eBay and the KK site. Do not re-run plan 20.

Exit when: ACCEPTANCE.md has those rows; phase 2 Done.
Do not: change pod statuses; call a marketplace.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 2 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Evidence query pack

```text
Do KK brain/brain-complete phase 3.

Read: README + PHASES phase 3; plan 05 decision-log column names; brain_act_log columns in 20261117_brain_act_log.sql; each shipped pod's smoke date from its EVIDENCE or README.

Do: Write docs/plans/brain/24-brain-complete/EVIDENCE-QUERIES.sql. Statements are SELECT or WITH only. Count marketplace writes after each shipped pod's smoke that have no decision row. Line 1 is a SQL comment with one calendar end date: 30 days after the latest of those smoke dates, unless this README already states a shorter date. Repeat that date in this README. Omit pods whose README says skipped by owner.

Exit when: the file is SELECT-only and names one end date; phase 3 Done.
Do not: run the SQL on live; call a marketplace; write a markdown file as the thing the runner will execute.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 3 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Evidence window

```text
Do KK brain/brain-complete phase 4. SOLO.

Read: EVIDENCE-QUERIES.sql + ACCEPTANCE.md + PHASES phase 4.

Do: If today's date is before the end date in the SQL comment, stop, leave this phase Not started, and do not run mark-phase. On or after that date, run:
node scripts/supabase/brain-exec-sql.mjs --file docs/plans/brain/24-brain-complete/EVIDENCE-QUERIES.sql --split
Write EVIDENCE.md with the date and the counts. Mark phase 4 Done only when every unaudited-write count is zero. If a count is not zero, list the ids, leave the phase Not started, and do not chain.

Exit when: EVIDENCE.md shows the end date and zero unaudited writes; phase 4 Done.
Do not: mark Done early; update listings; print secrets; use supabase db push.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 4 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Kill-switch drill

```text
Do KK brain/brain-complete phase 5. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover a live kill-switch drill.

Read: PHASES phase 5; scripts/brain/brain-killswitch-drill.mjs; each shipped pod README for a refuse command that already exists.

Do:
1. Read acts_enabled from brain_settings id 1. If it is already false, mark Blocked (kill switch already off) with no -Chain and do not run the drill.
2. Run `node scripts/brain/brain-killswitch-drill.mjs`. It sets acts_enabled false with is_test true, requires brain-safe-act preview to refuse kill_switch_off, and restores acts_enabled true in a finally block. Record that JSON in EVIDENCE.md.
3. For each of plans 21, 22, and 23 whose README is Done: set acts_enabled false with is_test true through the same brain-safe-act settings_update the drill uses, run only the refuse command that README already prints, then set acts_enabled true with is_test true before the next pod. A shipped pod with no refuse command is Blocked. A pod that says skipped by owner is not drilled.
4. End with acts_enabled true. Record off, refuse, and on for every drilled pod, including the decision_id the drill printed. Do not DELETE brain_decisions.

Exit when: EVIDENCE.md has those rows and acts_enabled is true; phase 5 Done.
Do not: leave the switch off; invent an actuator or a new mode; send email or push; call a marketplace write.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 5 -Status "Blocked (<reason>)"` with no -Chain, then stop. If the switch is still off, restore it first.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 5 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 6 - Restore drill

```text
Do KK brain/brain-complete phase 6. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover the restore drill.

Read: PHASES phase 6; scripts/brain/brain-backup-restore-drill.mjs; EVIDENCE.md from phase 5.

Do: Confirm acts_enabled is true. If it is false, Blocked with no -Chain. Run `node scripts/brain/brain-backup-restore-drill.mjs --json`. The script dumps public.brain_* tables (including any brain table pods 21-23 added) outside git, restores them inside a transaction, and always rolls back. Record pre counts, the rollback, and post-rollback live counts in EVIDENCE.md. Live counts must match the pre-drill counts.

Exit when: EVIDENCE.md records the match; phase 6 Done.
Do not: restore over orders or products; commit files under ~/.kk-brain-backups; print secrets.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 6 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 6 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 7 - Parked and orphan list

```text
Do KK brain/brain-complete phase 7.

Read: README + plan 02 README + plan 11 README + PHASES phase 7. List cron.job name and jobid with `node scripts/supabase/brain-exec-sql.mjs --query "select jobid, jobname, schedule, active from cron.job"`. Count supabase/functions/*/index.ts without printing env files.

Do: Write RETIRE.md. Quote plan 11's settlement of plan 02. If plan 02 is still an open park with no settlement sentence, stop and leave this phase Not started. List unused cron jobs and function folders, each with keep or retire. A retire row includes the exact command to run later, or the words "needs owner command". For a cron retire, the command is brain-exec-sql.mjs --query selecting cron.unschedule for that jobid only. The three functions deleted on 2026-12-05 stay a historical note. Run no unschedule and no delete in this phase.

Exit when: RETIRE.md exists and plan 02 is settled; phase 7 Done.
Do not: unschedule; delete; deploy.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 7 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Retire or archive

```text
Do KK brain/brain-complete phase 8. SOLO.
**Auto-run-gated:** off — wait for Justin's go in this chat before any command. Standing go does not cover unscheduling a job or archiving a function.

Read: RETIRE.md + PHASES phase 8.

Do: Run only rows the owner confirmed in this chat. If the owner confirms none, write "none" in the README and finish. A confirmed cron row runs only the unschedule query phase 7 wrote for that jobid (`node scripts/supabase/brain-exec-sql.mjs --query "..."`). A confirmed function row runs only the command written on that row. A row that says "needs owner command" and still has no command is Blocked. Do not unschedule every cron.job. Do not delete a function slug the owner did not name.

Exit when: the README states each change or "none"; phase 8 Done.
Do not: touch live listings; functions download; print secrets.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 8 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 8 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 9 - Handoff and runbook

```text
Do KK brain/brain-complete phase 9.

Read: README + ACCEPTANCE.md + EVIDENCE.md + RETIRE.md + PHASES phase 9; USAGE.md light and heavy classes.

Do: Write HANDOFF.md. Daily: bell, kill switch, stock traps. Weekly: usage number, Advisor, creative cap. Monthly: profit gates ($100, $150, $200) as Orders-page profit, Amazon subscription as a tool outside that number, restore reminder. Name which pods shipped and which were skipped. Link each pod runbook. Link HANDOFF.md from this README.

Exit when: HANDOFF.md is linked from this README; phase 9 Done.
Do not: change code or crons.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 9 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That marks this phase and starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Owner sign-off

```text
Do KK brain/brain-complete phase 10. SOLO.
**Auto-run-gated:** off — Justin writes the accept sentence in this chat. Smojo does not type it. Standing go does not cover sign-off.

Read: README + ACCEPTANCE.md + EVIDENCE.md + HANDOFF.md.

Do: Stop until this README contains Justin's accept sentence, the date, and any skip notes he wrote. Then mark the phase Done. Do not set index Status to Done in this phase (phase 11 does that). There is no SQL, deploy, pulse, or cron command in this phase.

Exit when: the owner's sentence and date are on this README; phase 10 Done.
Do not: draft the accept on the owner's behalf; start a new pod.
On hard failure: `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 10 -Status "Blocked (<reason>)"` with no -Chain, then stop.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 10 -Status Done -Chain` from the repo root and report its output (skip and say so if weekly usage is over ~70%).
Then stop.
```

## Phase 11 - Indexes + plan close (solo)

```text
Do KK brain/brain-complete phase 11. SOLO.

Read: README (owner accept must be present) + PHASES + ACCEPTANCE.md + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-10 are Done and no pod among 21, 22, 23 is still Not started (Done or skipped by owner with a date). Set Status Done (date) and the words Brain 2.0 (all channels accepted) on this README, docs/plans/brain/README.md, docs/plans/README.md, and the roadmap row. Set Auto-chain off. Leave Auto-run-gated off.

Exit when: those four say Done (date) and Brain 2.0 (all channels accepted); phase 11 Done.
Do not: mark complete while a pod is Not started; add another channel in this chat.

Chain: once Exit is true, run `powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/24-brain-complete -Phase 11 -Status Done` from the repo root (no `-Chain`) and report its output.
Then stop.
```
