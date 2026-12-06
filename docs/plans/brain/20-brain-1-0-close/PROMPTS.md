# KK Brain 1.0 close — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-1-0-close phase N`.
One phase per job. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs, never apply migrations or deploy, never spend money, never commit or push to main, never print secrets. Phases 9, 10, 11, and 12 are gated. Workers do not run them. Phase 12 is also time-gated: its Exit requires 30 days after Window start.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/brain-1-0-close phase 1. SOLO.

Read: this README + PHASES phase 1; ENDGAME.md "100% done" table and the plan map rows 05-20; each plan README under docs/plans/brain/05 through 19 (status line only); plan 02 and plan 18 status lines.

Do: List every plan 05-19 as Done or not. If any is not Done and this README has no written owner waiver naming it, stop and stay Not started. If all are Done or waived, mark this plan Active on its README and the brain index row. Map each capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself) to the plan that proves it. Note plan 02 and whether plan 18's trigger is a Smojo task or a cron.

Exit when: the findings list is in the README; phase 1 Done only if Active was legitimate.
Do not: mark later phases Done; call a marketplace; waive a plan yourself.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Audit skeleton

```text
Do KK brain/brain-1-0-close phase 2.

Read: README findings + PHASES phase 2; ENDGAME 100% table.

Do: Create docs/ops/brain-1-0-audit.md with seven capability rows and a proof column that names the live check. Leave result cells empty.

Exit when: all seven rows exist; phase 2 Done.
Do not: query production yet.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Read-only capability evidence

```text
Do KK brain/brain-1-0-close phase 3. SOLO.

Read: README + PHASES phase 3; the audit file; PROFIT-SOT.md.

Do: SELECT only. Fill each capability row with a live result or an explicit gap: decision rows, score rows, an experiment outcome, a site notification theme, Orders-page profit versus $100, $150, and $200, act-log rows for marketplace writes, kill-switch settings present. No marketplace APIs.

Exit when: all seven rows have a result or a gap; phase 3 Done.
Do not: INSERT or UPDATE; print secrets.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Window start

```text
Do KK brain/brain-1-0-close phase 4. SOLO.

Read: README + PHASES phase 4.

Do: Write a "Window start" line in this README with today's ISO date. That clock is what phase 12 waits on.

Exit when: the README has a parseable Window start date; phase 4 Done.
Do not: backdate it; change brain_settings.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Orphan sweep

```text
Do KK brain/brain-1-0-close phase 5.

Read: README + PHASES phase 5; supabase/config.toml function entries; supabase/functions directory names; scripts/supabase cron scripts; plan 02 and plan 04 evidence notes about the 100-function cap.

Do: Write docs/ops/brain-1-0-sweep.md with cron names, function folder names, config.toml names, and secret names only. Delete nothing. If a read-only functions list is available, paste counts, not tokens. Do not edit the audit file (phase 3 owns it in this wave).

Exit when: the sweep file exists and contains no secret value; phase 5 Done.
Do not: delete a function, cron, or secret.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Parked plan 02 check

```text
Do KK brain/brain-1-0-close phase 6.

Read: plan 02 README status; plan 11 README for how it left plan 02.

Do: Add one sentence to the audit file: plan 02 is Done, or still Parked, with the pointer plan 11 wrote.

Exit when: that sentence is in the audit file; phase 6 Done.
Do not: turn email delivery back on; edit plan 02 code.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Daily weekly monthly runbook

```text
Do KK brain/brain-1-0-close phase 7.

Read: README + PHASES phase 7; the audit file; plan 18 task text if docs/ops/brain-advisor.md exists; USAGE.md light versus heavy.

Do: Write docs/ops/brain-1-0-runbook.md with daily light checks (stock, do-not-list, bell), the weekly Advisor task, and a monthly pass (function cap, do-not-list list, usage). Do not add a cron.

Exit when: the file has daily, weekly, and monthly sections; phase 7 Done.
Do not: schedule a job.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Handoff

```text
Do KK brain/brain-1-0-close phase 8.

Read: README + PHASES phase 8; ENDGAME rows 21-23; the runbook.

Do: Write docs/ops/brain-1-0-handoff.md. State what 1.0 covers (eBay and the KK site), what stays human (end listing, spend, gate raises, do-not-list, backorder on marketplaces), and that Amazon, social, and TikTok wait on their gates. Link the audit and the runbook.

Exit when: the file links both docs; phase 8 Done.
Do not: start plan 21.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Kill-switch drill (GATED)

```text
Do KK brain/brain-1-0-close phase 9. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 9; plan 09 settings for acts_enabled.

Do: Read the current acts_enabled value. Turn it off. Prove a marketplace write path refuses. Restore the prior value. Record before, the refusal, and the restored value in the README.

Exit when: the README shows the switch is back to its prior value; phase 9 Done.
Do not: leave it off; perform a marketplace write.
```

## Phase 10 - Restore drill (GATED)

```text
Do KK brain/brain-1-0-close phase 10. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 10; plan 09 restore-drill notes.

Do: Rerun that brain-table restore drill. Record what was restored and a check that production settings match the pre-drill read.

Exit when: the README records the drill and the match; phase 10 Done.
Do not: restore over live orders or products.
```

## Phase 11 - Usage governor drill (GATED)

```text
Do KK brain/brain-1-0-close phase 11. SOLO.
Run by Auto with owner go. Workers do not run this phase.

Read: README + PHASES phase 11; USAGE.md; the manual usage field from plan 09.

Do: Read the current weekly usage number. Set it above about 70%. Show that a heavy path (Advisor) would skip and a light path (stock or do-not-list check) would still run. Restore the prior number.

Exit when: the README records the skip and the restored number; phase 11 Done.
Do not: leave the test number; start a heavy digest.
```

## Phase 12 - Owner sign-off (GATED, time-gated)

```text
Do KK brain/brain-1-0-close phase 12. SOLO.
Run by Auto with owner go. Workers do not run this phase.
Time gate: do not mark Done until the calendar date is at least 30 days after the Window start ISO date in this README.

Read: README Window start + PHASES phase 12; the audit file.

Do: Query marketplace writes in the window. Every one needs a decision row and an act-log row. Paste the result into the README. If any write is unaudited, stop and list it. When the window is clean, copy Justin's sentence Brain 1.0 accepted into this README. He has to say it; do not invent it.

Exit when: 30 days have elapsed, the query result is clean and pasted, and the README contains Brain 1.0 accepted; phase 12 Done.
Do not: sign for him; ignore an unaudited write.
```

## Phase 13 - Indexes + plan close (solo)

```text
Do KK brain/brain-1-0-close phase 13. SOLO.

Read: README + PHASES; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-12 are Done, including the acceptance sentence. Set Status Done (date) and Brain 1.0 accepted on this README, the top plans index, the brain index, and the roadmap row.

Exit when: those four say Done and Brain 1.0 accepted; phase 13 Done.
Do not: open plan 21's code; leave a 05-19 plan looking Active.
Then stop.
```
