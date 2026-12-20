# KK Brain family listing learning — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/family-listing-learning phase N`.

**Paused 2026-12-20 until plan 67 closes.** Every chat must read README "Amendment 2026-12-20" and PHASES first. Where a block below says the receiving SKU opens its own experiment, needs 200 impressions to teach, holds starved listings, or uses a reorder photo prior, the amendment and PHASES row text win.

**Promote gate:** if README Status is not Active, stop. Interview is locked. Do not implement until the owner promotes.

Usage-lean: read this plan’s README, PHASES, INTERVIEW, `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, and only the files the phase edits. Hard rules: per-SKU experiments stay the judge; transfer patterns, not exact strings; never transfer `inconclusive`; never auto-end; never touch do-not-list, frozen coins KK-0067 / KK-0069 / Lucky Set, backorder, or 0 stock; no customer email or push; no spend; no new Edge function; never print secrets; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing uncommitted files and never delete them; push only from a temp worktree off `origin/main`, no force. Gated phases 11–13 need owner go. One phase per job, then stop.

## Phase 1 — Promote + findings

```text
Do KK brain/family-listing-learning phase 1. SOLO.

Read: this plan's README, INTERVIEW, PHASES phase 1, plan 61 VISIBILITY-FINDINGS, and the Depends plan READMEs named in the README.

Do: exactly the PHASES phase 1 row. If the plan is not Active, stop. Otherwise record read-only findings in README.

Exit when: the PHASES phase 1 Exit column is true.
Do not: apply SQL; deploy; write a listing; invent interview locks.
Stop.
```

## Phase 2 — Family map + pattern schema

```text
Do KK brain/family-listing-learning phase 2.

Read: README locks, PHASES phase 2, phase 1 findings.

Do: exactly the PHASES phase 2 row. Write NOT APPLIED SQL and the family map only.

Exit when: the PHASES phase 2 Exit column is true.
Do not: apply SQL; add an Edge function.
Stop.
```

## Phase 3 — Pure family-learning rules

```text
Do KK brain/family-listing-learning phase 3.

Read: README locks, PHASES phase 3, phase 1 findings.

Do: exactly the PHASES phase 3 row. Pure module plus Node selftest only.

Exit when: the PHASES phase 3 Exit column is true.
Do not: call eBay; call a model; apply SQL.
Stop.
```

## Phase 4 — Close-path pattern writer

```text
Do KK brain/family-listing-learning phase 4. SOLO.

Read: README locks, PHASES phase 4, plan 45 evaluate/close path, phases 2–3 outputs.

Do: exactly the PHASES phase 4 row. Write family patterns on keep and refusals on revert only.

Exit when: the PHASES phase 4 Exit column is true.
Do not: deploy; change keep/revert math; transfer inconclusive.
Stop.
```

## Phase 5 — Text optimizer prior

```text
Do KK brain/family-listing-learning phase 5. SOLO.

Read: README locks, PHASES phase 5, plan 49 optimizer files, phase 3 rules.

Do: exactly the PHASES phase 5 row. Adapted drafts only. Receiving SKU still opens its own experiment.

Exit when: the PHASES phase 5 Exit column is true.
Do not: copy another SKU's exact title; deploy; live write.
Stop.
```

## Phase 6 — Photo optimizer prior

```text
Do KK brain/family-listing-learning phase 6. SOLO.

Read: README locks, PHASES phase 6, plans 51 and 62 photo rules.

Do: exactly the PHASES phase 6 row. v1 includes photos. Use this SKU’s own real photos only.

Exit when: the PHASES phase 6 Exit column is true.
Do not: generate images; copy another SKU's photo set.
Stop.
```

## Phase 7 — Cause-first gate

```text
Do KK brain/family-listing-learning phase 7. SOLO.

Read: README locks, PHASES phase 7, plan 61 visibility causes.

Do: exactly the PHASES phase 7 row. Cause-first is on.

Exit when: the PHASES phase 7 Exit column is true.
Do not: auto-end or merge listings; treat qty mismatch as a title cause.
Stop.
```

## Phase 8 — Create-time family prior

```text
Do KK brain/family-listing-learning phase 8. SOLO.

Read: README locks, PHASES phase 8, plan 52 / 28 draft path.

Do: exactly the PHASES phase 8 row. Create-time family priors are locked on.

Exit when: the PHASES phase 8 Exit column is true.
Do not: publish a listing from this phase.
Stop.
```

## Phase 9 — Activity happened copy

```text
Do KK brain/family-listing-learning phase 9.

Read: README locks, PHASES phase 9, plan 63 Activity bucket rules.

Do: exactly the PHASES phase 9 row. Happened-row copy only unless the lock requires Confirm.

Exit when: the PHASES phase 9 Exit column is true.
Do not: rewrite plan 63 choice rules.
Stop.
```

## Phase 10 — Runbook

```text
Do KK brain/family-listing-learning phase 10. SOLO.

Read: README locks, PHASES phase 10, ops docs named in the phase.

Do: exactly the PHASES phase 10 row.

Exit when: the PHASES phase 10 Exit column is true.
Do not: push.
Stop.
```

## Phase 11 — Apply + deploy (GATED)

```text
Do KK brain/family-listing-learning phase 11. SOLO. GATED.

Read: README, PHASES phase 11, EVIDENCE if present.

Do: owner go first. Then exactly the PHASES phase 11 row.

Exit when: the PHASES phase 11 Exit column is true.
Do not: supabase db push; print secrets; arm an unneeded cron.
Stop.
```

## Phase 12 — Live smoke (GATED)

```text
Do KK brain/family-listing-learning phase 12. SOLO. GATED.

Read: README, PHASES phase 12, EVIDENCE.

Do: owner go first. Then exactly the PHASES phase 12 row. Restore any live test write.

Exit when: the PHASES phase 12 Exit column is true.
Do not: leave smoke text live; touch frozen coins, DNL, or backorder.
Stop.
```

## Phase 13 — Scoped push + close (GATED)

```text
Do KK brain/family-listing-learning phase 13. SOLO. GATED.

Read: README, PHASES phase 13, EVIDENCE, docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md.

Do: owner go first. Confirm every earlier PHASES row is Done or Parked by a lock. Scoped push of named files only. Set Status Done (YYYY-MM-DD) and Auto-chain off on README and the three indexes.

Exit when: the PHASES phase 13 Exit column is true.
Do not: force push; unrelated files; start another plan.
Stop.
```
