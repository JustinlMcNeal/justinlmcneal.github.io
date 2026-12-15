# KK Brain books and tax - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/books-and-tax phase N`. Trimmed to 6 phases on 2026-12-15 (t207u).

**Owner approval:** Justin approved full run 2026-12-15 (t207u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

Hard rules for every block: usage-lean (read `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, this plan's README and PHASES, this block, and files it edits). Read-only P&L/tax/mileage reporting. Never file anything, never give tax advice, no bank connector. Mileage confirm/void run dry-run only in this plan. No customer email/SMS or push; no spend; never print `bots.json` or `.env`; no `supabase db push`; no `supabase functions download` in the repo root; SQL only via `node scripts/supabase/brain-exec-sql.mjs`; no Deno or `node:` imports under `supabase/functions/`. PUSH RULE (lesson from the 44/57/32 batch): push code only from a temp worktree off origin/main, no force, merging only this plan's additions into shared files (brain-ebay-pulse, brainScore*, brainLogCore.ts, brain.html, tabs.js, index.js, adminNav.js); never copy local checkout shared files over main. Every deployed backend change must also land on main; after the push confirm origin/main matches what was deployed. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 - Promote + findings + contract + category map

```text
Do KK brain/books-and-tax phase 1. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 - Labelled books view + tax-year function

```text
Do KK brain/books-and-tax phase 2. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 - Mileage module + mileage bell modes (propose / dry-run)

```text
Do KK brain/books-and-tax phase 3. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 - Books section in Tools + mount

```text
Do KK brain/books-and-tax phase 4. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 - Apply, deploy, read-only evidence (GATED)

```text
Do KK brain/books-and-tax phase 5. SOLO. GATED: covered by Justin t207u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 5.

Do: exactly the PHASES phase 5 row.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 - Runbook, scoped push + close (GATED)

```text
Do KK brain/books-and-tax phase 6. SOLO. GATED: covered by Justin t207u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 6.

Do: exactly the PHASES phase 6 row. PUSH RULE (lesson from the 44/57/32 batch): push code only from a temp worktree off origin/main, no force, merging only this plan's additions into shared files (brain-ebay-pulse, brainScore*, brainLogCore.ts, brain.html, tabs.js, index.js, adminNav.js); never copy local checkout shared files over main. Every deployed backend change must also land on main; after the push confirm origin/main matches what was deployed.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/36-books-and-tax -Phase 6 -Status Done
No -Chain.
On hard failure mark Blocked without -Chain.
Then stop.
```
