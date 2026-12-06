# KK Brain end game — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-end-game phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs, never apply migrations or deploy, never spend money, never commit or push to main, never print secrets, never sign "Brain complete" for Justin. Phases 10, 11, 12, and 13 are gated: workers do not run them. Auto runs those with Justin's go. Phase 13 is also time-gated (window start plus 30 days) and is not dispatched by auto-chain.

Plan 24 means all channels accepted. It is not this close.

---

## Phase 1 - Promote + findings (solo)

```text
Do KK brain/brain-end-game phase 1. SOLO.

Read: this plan README + PHASES phase 1; docs/plans/brain/ENDGAME.md (the 100% table and the plan map through 40); the README status lines of plans 20, 24, and 25 through 39.

Do: Promote only when plan 20 is Done, plan 24 is Done or skipped by owner, and each of 25-39 is Done or dropped by owner with his words and a date. If any plan is still Not started and has no drop note, stop and leave this plan Not started. List each status under Phase 1 findings. Count functions. Do not call plan 24 the final close. Mark the indexes and roadmap row Active only when the condition holds.

Exit when: the findings list every plan; indexes are Active only if the condition holds; phase 1 is Done.
Do not: waive a plan yourself; edit pod code; mark Brain complete; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Capability audit skeleton

```text
Do KK brain/brain-end-game phase 2.

Read: ENDGAME.md "What 100% done means" and the plan map; PHASES phase 2.

Do: Write AUDIT.md in this folder. One row for Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, and Governs itself. One row per pod 21, 22, and 23. One row per plan 25 through 39. Leave the proof column empty.

Exit when: those rows exist and the proof column is empty; phase 2 is Done.
Do not: run live queries; change a plan status; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Wishlist map

```text
Do KK brain/brain-end-game phase 3.

Read: VISION.md, AUTONOMY.md, FUTURE.md, DASHBOARD-BRAINSTORM.md, MARKETING-CONTEXT.md (section headings); PHASES phase 3; ENDGAME plan map.

Do: Write WISHLIST.md. Each source section maps to a plan number or an explicit deferral. Status column stays blank for phase 4. Etsy is Dropped because CHANNELS bans it. The expenses page rework is Deferred to the roadmap Later list, not a brain plan. Baestao MCP maps to plan 31. Do not invent a plan number above 40.

Exit when: every source section has a plan or a deferral; phase 3 is Done.
Do not: rewrite the foundation files; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Fill statuses

```text
Do KK brain/brain-end-game phase 4. SOLO.

Read: AUDIT.md; WISHLIST.md; Phase 1 findings; PHASES phase 4.

Do: Read-only. Set every row to Done, Dropped, or Deferred and write the reason. A drop quotes the owner and the date. A missing capability stays a named gap. Do not build the gap.

Exit when: every row has a status and a reason; phase 4 is Done.
Do not: INSERT or UPDATE live data; start a feature; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 5 - Window start

```text
Do KK brain/brain-end-game phase 5. SOLO.

Read: README heading "Window start"; PHASES phase 5.

Do: Write today's ISO date under Window start. Do not backdate it. That date starts the 30-day clock for phase 13.

Exit when: the README has Window start and a parseable date; phase 5 is Done.
Do not: flip the kill switch; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 6 - Evidence query pack

```text
Do KK brain/brain-end-game phase 6.

Read: README Window start; brain_decisions and brain_act_log columns from plans 05 and 04; PHASES phase 6.

Do: Write EVIDENCE-QUERIES.md. Read-only SQL for marketplace act rows in the window that lack a decision id or an act-log row. State the window end date as start plus 30 days. Do not run the SQL on live in this phase.

Exit when: the file has the SQL and the end date; phase 6 is Done.
Do not: call a marketplace; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 7 - Retirement list

```text
Do KK brain/brain-end-game phase 7.

Read: plan 09 security notes; scripts/supabase cron file names; supabase/config.toml function headers; plan 02 README; PHASES phase 7.

Do: Write RETIRE.md. List cron names, function folder names, secret names only, and parked plans including plan 02. Recommend keep or retire for each. No secret values.

Exit when: each candidate has keep or retire; phase 7 is Done.
Do not: unschedule; delete a function; print a secret; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 8 - Security re-audit

```text
Do KK brain/brain-end-game phase 8.

Read: plan 09 SECURITY-AUDIT.md if it exists; PHASES phase 8; supabase/config.toml brain and send-push blocks.

Do: Write SECURITY-REAUDIT.md. For every brain_ table and brain function, note RLS, grants, verify_jwt, and in-code auth. Record that run-migration, run-migration-inventory, and db-check were deleted on 2026-12-05. Record send-push-notification auth as plan 11 left it. No secret values.

Exit when: the file names each brain table and function; phase 8 is Done.
Do not: change grants; deploy; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 9 - Phone handbook

```text
Do KK brain/brain-end-game phase 9.

Read: AUDIT.md; plan 38 README (away mode and needs-me); plan 37 README (coverage vs bank); FISCAL.md; PHASES phase 9.

Do: Write HANDBOOK.md a phone can use. Headings: what needs me, kill switch, away mode, gates $100 / $150 / $200, tools are not in the profit number, what stays human (end listing, spend, gate raises). Link the audit. No step that requires a desktop-only control for an approval.

Exit when: those headings exist and the audit is linked; phase 9 is Done.
Do not: change code; do another phase.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 10 - Kill-switch drill (GATED: owner go)

```text
Do KK brain/brain-end-game phase 10. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: plan 09 kill-switch notes; PHASES phase 10.

Do: Read acts_enabled, turn it off, prove a marketplace write path refuses, restore the prior value. Write before and after in EVIDENCE.md.

Exit when: evidence shows refuse-while-off and the restored value; phase 10 is Done.
Do not: leave the switch off; write to a marketplace; send push or email.
Stop.
```

## Phase 11 - Restore drill (GATED: owner go)

```text
Do KK brain/brain-end-game phase 11. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: plan 09 RESTORE-DRILL.sql if it exists; PHASES phase 11.

Do: Rerun the brain-table restore inside a transaction that rolls back. Record counts in EVIDENCE.md. Do not replace orders or products. Do not commit a dump.

Exit when: before and after counts match; phase 11 is Done.
Do not: print credentials.
Stop.
```

## Phase 12 - Usage drill (GATED: owner go)

```text
Do KK brain/brain-end-game phase 12. SOLO.
Not dispatched to workers. Auto runs this with Justin's go.

Read: USAGE.md; PHASES phase 12.

Do: Set usage_week_pct above about 70, show heavy work would skip and light checks would still run, then restore the prior number. Record both in EVIDENCE.md.

Exit when: the skip rule and the restored number are in evidence; phase 12 is Done.
Do not: leave the test number in place; start a heavy digest.
Stop.
```

## Phase 13 - Owner sign-off (GATED, time-gated)

```text
Do KK brain/brain-end-game phase 13. SOLO.
Not dispatched to workers. Auto runs this with Justin, and only on or after Window start plus 30 days.

Read: EVIDENCE-QUERIES.md; RETIRE.md; HANDBOOK.md; README Window start.

Do: Run the evidence queries read-only. Require zero marketplace writes in the window that lack a decision row and an act-log row. Paste the result into EVIDENCE.md. Retire or delete a row only if Justin names it in this chat. Copy his sentence Brain complete and the date into this README. If the date rule is not met, stop without marking Done.

Exit when: window start plus 30 days has passed; the query shows zero gaps; the README contains Brain complete and a date; phase 13 is Done.
Do not: sign on his behalf; ignore a stray write; backdate the window.
Stop.
```

## Phase 14 - Indexes + plan close (solo)

```text
Do KK brain/brain-end-game phase 14. SOLO.

Read: README + PHASES + EVIDENCE.md + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm phases 1-13 are Done, including the time-gated sign-off. Set Status Done (date) and the words Brain complete on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: those four say Done (date) and Brain complete; phase 14 is Done.
Do not: mark complete while a plan 25-39 is still Not started; add phases; start another plan's code.
Stop.
```
