# KK Brain listing diagnosis and listing agent — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/listing-diagnosis-agent phase N`.

**Promote gate:** if plan 64 is not Done, or README Status is not Active, stop. Do not implement until the owner promotes after plan 64 is Done.

Usage-lean: read this plan’s README, PHASES, `CAUSES.md` when it exists, `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, and only the files the phase edits. Hard rules: diagnosis before review before writes; KK Listings never writes a listing; missing diagnosis holds listing optimizer writes; never auto-end; never touch do-not-list; never invent qty; unlabeled sale is not a loss; one open experiment; family freeze wins for that lever; no customer email or push; no spend; no new Edge function; never print secrets; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; never delete uncommitted files; push only from a temp worktree off `origin/main`, no force. Gated phases 23–28 need owner go. One phase per job, then stop.

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/listing-diagnosis-agent phase 1. SOLO chat.

Read: this plan's README + PHASES phase 1, plan 64 README and PHASES status, docs/plans/brain/README.md, docs/plans/README.md, docs/plans/roadmap.md.

Do: exactly the PHASES phase 1 row. Hard-stop unless plan 64 is Done and Justin promoted this plan. Read-only findings.

Exit when: Phase 1 findings are in README and PHASES phase 1 is Done.
Do not: apply SQL; deploy; write a listing; start while plan 64 is open.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 — Cause contract

```text
Do KK brain/listing-diagnosis-agent phase 2.

Read: README Locked decisions and Cause contract; PHASES phase 2.

Do: Write CAUSES.md exactly as PHASES phase 2 requires.

Exit when: CAUSES.md covers every README cause and the losing-sale rule; phase 2 Done.
Do not: write code; invent a lever outside the lock.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 2 -Status Done -Chain
Then stop.
```

## Phase 3 — Diagnosis schema

```text
Do KK brain/listing-diagnosis-agent phase 3.

Read: README; PHASES phase 3; phase 1 prefix finding.

Do: Write the NOT APPLIED migration, check, and rollback. RLS admin SELECT / service ALL. Anon revoked.

Exit when: files exist; header NOT APPLIED; check has no writes; phase 3 Done.
Do not: apply SQL; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 3 -Status Done -Chain
Then stop.
```

## Phase 4 — Pure diagnosis rules

```text
Do KK brain/listing-diagnosis-agent phase 4.

Read: CAUSES.md; PHASES phase 4; plan 65 floor rules; plan 64 freeze rule if plan 64 is Done.

Do: Add the pure module and selftest named by PHASES phase 4.

Exit when: selftest exits 0; phase 4 Done.
Do not: call eBay or a model; write SQL live.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 4 -Status Done -Chain
Then stop.
```

## Phase 5 — Rank and fail-closed rules

```text
Do KK brain/listing-diagnosis-agent phase 5.

Read: README locks for rank, caps, fail closed, and usage skip; PHASES phase 5.

Do: Extend the selftest exactly as PHASES phase 5 requires.

Exit when: selftest exits 0; phase 5 Done.
Do not: change live caps; deploy.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 5 -Status Done -Chain
Then stop.
```

## Phase 6 — Diagnosis writer (solo)

```text
Do KK brain/listing-diagnosis-agent phase 6. SOLO chat.

Read: PHASES phase 6; brain-ebay-pulse mode pattern; phase 1 fact sources.

Do: Add listing_diagnose. Write diagnosis rows only. Dry run writes nothing. No marketplace write.

Exit when: PHASES phase 6 Exit is true.
Do not: deploy; arm cron; write a listing.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 6 -Status Done -Chain
Then stop.
```

## Phase 7 — Review window code (solo)

```text
Do KK brain/listing-diagnosis-agent phase 7. SOLO chat.

Read: PHASES phase 7; LISTING-AGENT rules in README even if the standing-order file is not written yet.

Do: Add listing_review. Smojo review until the bot exists. No listing write. Usage and away skip keeps the diagnosis lever.

Exit when: PHASES phase 7 Exit is true.
Do not: create a bot; write a listing; deploy.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 7 -Status Done -Chain
Then stop.
```

## Phase 8 — Title and description consumer (solo)

```text
Do KK brain/listing-diagnosis-agent phase 8. SOLO chat.

Read: PHASES phase 8; listing text nightly picker; diagnosis rank and hold rules.

Do: Text optimize writes or drafts only the reviewed title or description lever.

Exit when: PHASES phase 8 Exit is true.
Do not: deploy; live title write.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 8 -Status Done -Chain
Then stop.
```

## Phase 9 — Photo consumer (solo)

```text
Do KK brain/listing-diagnosis-agent phase 9. SOLO chat.

Read: PHASES phase 9; listing photo nightly picker; plan 51 site copy path.

Do: Photo optimize writes only the reviewed photos lever.

Exit when: PHASES phase 9 Exit is true.
Do not: deploy; live photo write.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 9 -Status Done -Chain
Then stop.
```

## Phase 10 — Price, ads, Best Offer, site price consumer (solo)

```text
Do KK brain/listing-diagnosis-agent phase 10. SOLO chat.

Read: PHASES phase 10; priceOfferOptimizeNightly; plan 65 floor and label-pending rules.

Do: Money optimize writes only the reviewed money lever. Site price only when the product is also on the site.

Exit when: PHASES phase 10 Exit is true.
Do not: deploy; live price write.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 10 -Status Done -Chain
Then stop.
```

## Phase 11 — Category and specifics consumer (solo)

```text
Do KK brain/listing-diagnosis-agent phase 11. SOLO chat.

Read: PHASES phase 11; plan 61 visibility write path.

Do: Category and specifics writes run only for the reviewed lever.

Exit when: PHASES phase 11 Exit is true.
Do not: deploy; live category write.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 11 -Status Done -Chain
Then stop.
```

## Phase 12 — Multi-buy and pack handoff (solo)

```text
Do KK brain/listing-diagnosis-agent phase 12. SOLO chat.

Read: PHASES phase 12; plan 58 multi-buy path; plan 53 pack path; phase 1 clock findings.

Do: Multi-buy and pack writes run only for the reviewed lever. Leave qty sync, revive, and seller offers on their own paths.

Exit when: PHASES phase 12 Exit is true.
Do not: deploy; create a pack live; change qty.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 12 -Status Done -Chain
Then stop.
```

## Phase 13 — Hold-all proof (solo)

```text
Do KK brain/listing-diagnosis-agent phase 13. SOLO chat.

Read: PHASES phase 13; the consumers from phases 8-12.

Do: Dry-prove that a failed diagnosis pass writes zero listing optimizer changes. Qty sync dry path still runs.

Exit when: dry proof records zero listing optimizer writes; phase 13 Done.
Do not: live write; disable qty sync.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 13 -Status Done -Chain
Then stop.
```

## Phase 14 — KK Listings standing orders

```text
Do KK brain/listing-diagnosis-agent phase 14.

Read: README locks; CAUSES.md; PHASES phase 14; plan 38 ROUTING.md.

Do: Write LISTING-AGENT.md with read / decide / never / escalate.

Exit when: LISTING-AGENT.md exists; phase 14 Done.
Do not: create the bot; write a listing.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 14 -Status Done -Chain
Then stop.
```

## Phase 15 — Smojo routing

```text
Do KK brain/listing-diagnosis-agent phase 15.

Read: LISTING-AGENT.md; plan 38 ROUTING.md; PHASES phase 15.

Do: Add the diagnosis and review route. Justin still talks only to Smojo.

Exit when: routing row and reply path exist; phase 15 Done.
Do not: give Justin a direct KK Listings chat.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 15 -Status Done -Chain
Then stop.
```

## Phase 16 — Performance diagnosis

```text
Do KK brain/listing-diagnosis-agent phase 16.

Read: PHASES phase 16; js/admin/brain/performanceRender.js, performanceRows.js, scores.js.

Do: Show today’s cause, lever, rank, and review state on each active eBay listing. node --check touched JS.

Exit when: Performance shows cause and lever; phase 16 Done.
Do not: add a new Tools tab.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 16 -Status Done -Chain
Then stop.
```

## Phase 17 — What-needs-me exceptions

```text
Do KK brain/listing-diagnosis-agent phase 17.

Read: PHASES phase 17; js/admin/brain/crewMobile.js needs-me list.

Do: Show the exception kinds PHASES names. Keep healthy rows off that list.

Exit when: exception kinds appear; healthy rows do not; phase 17 Done.
Do not: auto-approve an exception.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 17 -Status Done -Chain
Then stop.
```

## Phase 18 — Activity cause copy

```text
Do KK brain/listing-diagnosis-agent phase 18.

Read: PHASES phase 18; js/admin/brain/activityCopy.js; plan 63 bucket rules.

Do: Activity records the named cause and the write or hold. Keep plan 63 buckets.

Exit when: copy selftest covers a diagnosis write row and a hold row; phase 18 Done.
Do not: rewrite plan 63 choice rules.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 18 -Status Done -Chain
Then stop.
```

## Phase 19 — Dry diagnosis audit (solo)

```text
Do KK brain/listing-diagnosis-agent phase 19. SOLO chat.

Read: PHASES phase 19; CAUSES.md.

Do: Read-only audit of every active eBay listing into DIAGNOSIS-AUDIT.md. Start EVIDENCE.md.

Exit when: audit lists every active eBay listing; phase 19 Done.
Do not: marketplace writes; invent missing labels.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 19 -Status Done -Chain
Then stop.
```

## Phase 20 — Runbook

```text
Do KK brain/listing-diagnosis-agent phase 20.

Read: README locks; EVIDENCE.md; LISTING-AGENT.md; ROUTING.md.

Do: Write docs/ops/listing-diagnosis-agent.md and this plan's RUNBOOK.md, including rollback.

Exit when: both files exist and name rollback; phase 20 Done.
Do not: push; deploy.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 20 -Status Done -Chain
Then stop.
```

## Phase 21 — Cron SQL (solo)

```text
Do KK brain/listing-diagnosis-agent phase 21. SOLO chat.

Read: PHASES phase 21; current optimizer cron hour-guard pattern.

Do: Write NOT APPLIED cron SQL for 3:15 AM ET diagnose and 3:40 AM ET review.

Exit when: SQL exists and stays unapplied; phase 21 Done.
Do not: apply cron; deploy.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 21 -Status Done -Chain
Then stop.
```

## Phase 22 — Pre-deploy check (solo)

```text
Do KK brain/listing-diagnosis-agent phase 22. SOLO chat.

Read: PHASES phase 22; EVIDENCE.md.

Do: Run the named selftests. Confirm new SQL is still NOT APPLIED. Record commands in EVIDENCE.md.

Exit when: selftests exit 0; SQL unapplied; phase 22 Done.
Do not: deploy; apply SQL.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 22 -Status Done -Chain
Then stop.
```

## Phase 23 — Apply + deploy (GATED, solo)

```text
Do KK brain/listing-diagnosis-agent phase 23. SOLO chat.
Wait for Justin's go. Standing go does not cover apply or deploy.

Read: PHASES phase 23; EVIDENCE.md; NOT APPLIED SQL.

Do: After go, backup, apply schema and cron, deploy touched functions only, prove 401, dry diagnose writes no listing.

Exit when: schema and cron live; 401 holds; dry diagnose writes 0 listings; phase 23 Done.
Do not: supabase db push; live listing write; print secrets.

On hard failure: Blocked without -Chain.
Then stop.
```

## Phase 24 — Dry run proof (GATED, solo)

```text
Do KK brain/listing-diagnosis-agent phase 24. SOLO chat.
Wait for Justin's go.

Read: PHASES phase 24; EVIDENCE.md.

Do: After go, dry diagnose, dry review, and dry title, photo, and price runs. Written listing count must be 0.

Exit when: dry proof recorded; writes 0; phase 24 Done.
Do not: live listing write.

On hard failure: Blocked without -Chain.
Then stop.
```

## Phase 25 — Live night (GATED, solo)

```text
Do KK brain/listing-diagnosis-agent phase 25. SOLO chat.
Wait for Justin's go. A forced real run needs that go in this chat.

Read: PHASES phase 25; EVIDENCE.md; DIAGNOSIS-AUDIT.md.

Do: After go, record one live night. Writes used only the named lever. Caps held. A labeled losing sale has a named cause.

Exit when: live night recorded; phase 25 Done.
Do not: touch DNL or frozen coins.

On hard failure: Blocked without -Chain.
Then stop.
```

## Phase 26 — Bot creation (GATED, solo)

```text
Do KK brain/listing-diagnosis-agent phase 26. SOLO chat.
Wait for Justin's go. Standing go does not cover bot creation.

Read: LISTING-AGENT.md; PHASES phase 26.

Do: After go, create KK Listings only, or Justin creates it. Load standing orders. Record name and date. No tokens.

Exit when: KK Listings exists with standing orders; phase 26 Done.
Do not: create without go; create another bot; print secrets.

On hard failure: Blocked without -Chain.
Then stop.
```

## Phase 27 — Bot trial (GATED, solo)

```text
Do KK brain/listing-diagnosis-agent phase 27. SOLO chat.
Wait for Justin's go.

Read: LISTING-AGENT.md; ROUTING.md; PHASES phase 27.

Do: After go, one diagnosis review through Smojo. Agent confirms or changes one lever with a data reason. Agent writes 0 listings.

Exit when: trial recorded; phase 27 Done.
Do not: let the agent write a listing; skip Smojo.

On hard failure: Blocked without -Chain.
Then stop.
```

## Phase 28 — Scoped push + close (GATED, solo)

```text
Do KK brain/listing-diagnosis-agent phase 28. SOLO chat.
Wait for Justin's go.

Read: README + PHASES + EVIDENCE.md + RUNBOOK.md + both plan indexes + roadmap.

Do: Confirm phases 1-27 Done. Scoped push of only this plan's files. Set Status Done (YYYY-MM-DD) and Auto-chain off on this README, docs/plans/README.md, docs/plans/brain/README.md, and the roadmap row.

Exit when: four statuses Done (date); phase 28 Done.
Do not: force push; unrelated files; start plan 41.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/66-listing-diagnosis-agent -Phase 28 -Status Done
(no -Chain)
Then stop.
```

## Suggested first parallel set

```text
After phase 1 is Done:
Chat 1: Do KK brain/listing-diagnosis-agent phase 2
Chat 2: Do KK brain/listing-diagnosis-agent phase 3
```
