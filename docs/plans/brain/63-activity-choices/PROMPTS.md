# KK Brain Activity choices — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/activity-choices phase N`. Trimmed 2026-12-16 from 16 phases to 6; each block names the old phases it covers.

Usage-lean: read `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: show the full date-window feed; Approve/Deny only through existing confirm/dismiss/`brain-safe-act` paths; never auto-end; never spend without Approve; never touch do-not-list, frozen coins KK-0067 / KK-0069 / Lucky Set, or backorder; conservative guesses only (heavier weight, higher cost, floor still required); no customer email or push; no spend; no new Edge function; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing uncommitted files and never delete them; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5–6 need owner go. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 — Promote + findings + copy buckets + schema (old 1, 2, 4)

```text
Do KK brain/activity-choices phase 1. SOLO.

Read: this plan's README Locked decisions and PHASES phase 1, plus js/admin/brain/activityCopy.js and supabase/migrations/20270242_v_brain_activity.sql.

Do: exactly the PHASES phase 1 row. Read-only findings first, then the pure copy/bucket map + selftest, then write NOT APPLIED SQL only.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/63-activity-choices -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 — Activity filters + choice chrome (old 3)

```text
Do KK brain/activity-choices phase 2. SOLO.

Read: this plan's README locks and PHASES phase 2, plus activity.js, activityCopy.js, brain.html, crewMobile hasConfirmStep, adminNav confirm helpers.

Do: exactly the PHASES phase 2 row. Default feed still shows the 7-day window. Add Needs me / Happened / Blocked / Notes. Choice rows get Approve/Deny or Fix/Leave off plus why, before/after, expected profit, undo. Same-lever batch only.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/63-activity-choices -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 — Writers, quiet sensors, autofill, ads pause, qty raise, choice paths, snooze (old 5–12)

```text
Do KK brain/activity-choices phase 3. SOLO.

Read: this plan's README writer, holds autofill, ads-at-0, qty-raise, under-$2, season, propose-end / restock / advisor, and Deny locks, PHASES phase 3, the phase 1 findings, the pulse/sensor files phase 1 named, listingCreateAfterReceiveCore.ts, bundleListingCreateCore.ts, the plan 54 ads write/undo path, and the snooze migration from phase 1.

Do: exactly the PHASES phase 3 row. One live row per issue_key; stop leftover proposal bells for already-auto levers; conservative hold fill only; ads pause at 0 sellable and restore on return; plan 48 qty raise path only; one under-$2 row per weak SKU with no auto-apply; Approve/Deny for season tilt, propose-end, parcel, and advisor items; 14-day SKU+lever snooze on Deny. Do not delete history, deploy, apply SQL, or write live marketplaces.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/63-activity-choices -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 — Runbook (old 13)

```text
Do KK brain/activity-choices phase 4. SOLO.

Read: this plan's README and PHASES phase 4, plus docs/plans/brain/56-brain-activity-log/RUNBOOK.md.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/63-activity-choices -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 — Apply + deploy (GATED) (old 14)

```text
Do KK brain/activity-choices phase 5. SOLO. GATED: run only with owner go.

Read: this plan's README and PHASES phase 5, plus the migration.

Do: exactly the PHASES phase 5 row. Evidence in EVIDENCE.md.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/63-activity-choices -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 — Live smoke + scoped push + close (GATED) (old 15, 16)

```text
Do KK brain/activity-choices phase 6. SOLO. GATED: run only with owner go.

Read: this plan's README and PHASES phase 6, plus docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md.

Do: exactly the PHASES phase 6 row. Restore any live test write. Evidence in EVIDENCE.md. Then temp worktree push, no force; Status Done on plan + three indexes + roadmap; Auto-chain off.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/63-activity-choices -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop. (no -Chain — last phase)
```
