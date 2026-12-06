# Brain 2.0 (all channels accepted) — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/brain-complete phase N`.

Hard rules for every block: never call eBay, Amazon, TikTok, or social APIs; never apply migrations or deploy; never spend money; never commit or push to main; never print secrets. Phases 5, 6, 8, and 10 are gated: Auto runs them with owner go. Workers do not run them. Phase 4 stays Not started until its evidence end date.

---

## Phase 1 - Promote + findings

```text
Do KK brain/brain-complete phase 1. SOLO.

Read: this README + PHASES phase 1; docs/plans/brain/ENDGAME.md (100% done table and plan map); READMEs for plans 20, 21, 22, 23, and 02-ebay-pulse; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: List each pod status in this README. Promote this plan, the brain index, the top index, and the roadmap row to Active only when plan 20 is Done and each of 21, 22, and 23 is Done or contains the words skipped by owner. Otherwise leave Not started and name the gap. Do not write Brain 2.0 (all channels accepted).

Exit when: the status list and pass or fail are in the README; phase 1 Done.
Do not: edit pod function code; mark a pod Done from here.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 2 - Pod acceptance matrix

```text
Do KK brain/brain-complete phase 2.

Read: README findings + ENDGAME.md 100% done table + PHASES phase 2; plan 20's evidence note if it has one.

Do: Write ACCEPTANCE.md. One row per capability (Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself) citing the plan that proved it. One row per pod 20, 21, 22, 23. A skip quotes the owner's sentence and the date from that pod README. Cite plan 20 for eBay and the KK site. Do not re-run plan 20.

Exit when: ACCEPTANCE.md has those rows; phase 2 Done.
Do not: change pod statuses; call a marketplace.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 3 - Evidence query pack

```text
Do KK brain/brain-complete phase 3.

Read: README + PHASES phase 3; plan 05 decision-log column names; brain_act_log columns in 20261117_brain_act_log.sql; each shipped pod's smoke date from its EVIDENCE or README.

Do: Write EVIDENCE-QUERIES.md. SQL is read-only. It counts marketplace writes after each shipped pod's smoke that have no decision row. Set the window end to 30 days after the latest of those smoke dates, unless the owner already wrote a shorter date. Skipped pods are omitted.

Exit when: the file contains the SQL and one calendar end date; phase 3 Done.
Do not: run the SQL on live in this phase; call a marketplace.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job.
Then stop.
```

## Phase 4 - Evidence window

```text
Do KK brain/brain-complete phase 4. SOLO.

Read: EVIDENCE-QUERIES.md + ACCEPTANCE.md + PHASES phase 4.

Do: If today's date is before the end date in the query file, stop and leave this phase Not started. On or after that date, run the queries read-only and write EVIDENCE.md with the date and the counts. Mark phase 4 Done only when every count of unaudited writes is zero. If a count is not zero, list the ids and leave the phase Not started.

Exit when: EVIDENCE.md shows the end date and zero unaudited writes; phase 4 Done.
Do not: mark Done early; update listings; print secrets.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job (phase 5 is gated, so expect to wait on the owner).
Then stop.
```

## Phase 5 - Kill-switch drill

```text
Do KK brain/brain-complete phase 5. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. Using the plan 09 kill switch, turn acts off, prove each shipped pod actuator refuses (Amazon qty, social queue, TikTok sync — skip a pod the owner skipped), turn acts back on, and confirm a read still works. Record off, refuse, and on in EVIDENCE.md with a decision row for the drill. Do not leave the switch off. Do not send push or email.
```

## Phase 6 - Restore drill

```text
Do KK brain/brain-complete phase 6. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. Repeat the plan 09 backup and restore drill for brain tables, including any table plans 21-23 actually created. Record row counts before and after in EVIDENCE.md. Do not restore unrelated schemas. Do not print secrets. Run only after phase 5 left the kill switch on.
```

## Phase 7 - Parked and orphan list

```text
Do KK brain/brain-complete phase 7.

Read: README + plan 02 README + plan 11 README (how parked email was settled) + PHASES phase 7; scripts/supabase for cron installers. Count supabase/functions/*/index.ts without printing env files.

Do: Write RETIRE.md. Plan 02 must show the settlement plan 11 recorded; if it is still an open park, say so and do not mark this phase Done. List cron names and function folders that are unused, each with keep or retire. The three functions deleted on 2026-12-05 stay a historical note.

Exit when: RETIRE.md exists and plan 02 is settled; phase 7 Done.
Do not: unschedule; delete; deploy.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job (phase 8 is gated, so expect to wait on the owner).
Then stop.
```

## Phase 8 - Retire or archive

```text
Do KK brain/brain-complete phase 8. SOLO.

Gated. Auto runs this with the owner's go. Workers do not run this block. Unschedule or archive only RETIRE.md rows the owner confirmed. If none are confirmed, write "none" in the README and stop. Do not delete a function the owner did not name. Do not change live listings.
```

## Phase 9 - Handoff and runbook

```text
Do KK brain/brain-complete phase 9.

Read: README + ACCEPTANCE.md + EVIDENCE.md + RETIRE.md + PHASES phase 9; USAGE.md light and heavy classes.

Do: Write HANDOFF.md. Daily: bell, kill switch, stock traps. Weekly: usage number, Advisor, creative cap. Monthly: profit gates ($100, $150, $200), Amazon subscription, restore reminder. Name which pods shipped and which were skipped. Link each pod runbook.

Exit when: HANDOFF.md is linked from this README; phase 9 Done.
Do not: change code or crons.

Chain: once the PHASES row is Done, run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%). That starts the next phase as a NEW job (phase 10 is gated, so expect to wait on the owner).
Then stop.
```

## Phase 10 - Owner sign-off

```text
Do KK brain/brain-complete phase 10. SOLO.

Gated. Auto runs this with the owner. Workers do not run this block. Justin writes an accept sentence and the date on this plan README, including any skipped pods. Do not type the accept on the owner's behalf. Do not set index Status to Done in this phase (phase 11 does that).
```

## Phase 11 - Indexes + plan close (solo)

```text
Do KK brain/brain-complete phase 11. SOLO.

Read: README (owner accept must be present) + PHASES + ACCEPTANCE.md + EVIDENCE.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: Confirm phases 1-10 are Done and no pod among 21, 22, 23 is still Not started (Done or skipped by owner). Set Status Done (date) and the words Brain 2.0 (all channels accepted) on this README, docs/plans/brain/README.md, docs/plans/README.md, and the roadmap row.

Exit when: those four say Done (date) and Brain 2.0 (all channels accepted); phase 11 Done.
Do not: mark complete while a pod is Not started; add another channel in this chat.
Stop.
```
