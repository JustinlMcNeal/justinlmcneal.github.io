# KK Brain cashflow forecast - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/cashflow-forecast phase N`. Trimmed to 6 phases on 2026-12-15 (t208u).

**Owner approval:** Justin approved full run 2026-12-15 (t208u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

Hard rules for every block: usage-lean (read `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, this plan's README and PHASES, this block, and files it edits). Propose and read-only: answer "can we afford X" only; never spend, place an order, connect a bank, turn cash alerts on, or insert a cashflow bell. No customer email/SMS or push; never print `bots.json` or `.env`; no `supabase db push`; no `supabase functions download` in the repo root; SQL only via `node scripts/supabase/brain-exec-sql.mjs`; no Deno or `node:` imports under `supabase/functions/`. PUSH RULE (lesson from the 44/57/32 batch): push code only from a temp worktree off origin/main, no force, merging only this plan's additions into shared files (brain-ebay-pulse, brainLogCore.ts, brain.html, tabs.js, index.js, adminNav.js); never copy local checkout shared files over main. Every deployed backend change must also land on main; after the push confirm origin/main matches what was deployed. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 - Promote + findings + cash sources + double-count rules

```text
Do KK brain/cashflow-forecast phase 1. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 - Forecast view + afford math module

```text
Do KK brain/cashflow-forecast phase 2. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 - Pulse cashflow mode + afford answer (dry, read-only)

```text
Do KK brain/cashflow-forecast phase 3. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 - Cash section in Tools + mount

```text
Do KK brain/cashflow-forecast phase 4. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 - Apply, deploy, dry forecast evidence (GATED)

```text
Do KK brain/cashflow-forecast phase 5. SOLO. GATED: covered by Justin t208u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 5.

Do: exactly the PHASES phase 5 row.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 - Runbook, scoped push + close (GATED)

```text
Do KK brain/cashflow-forecast phase 6. SOLO. GATED: covered by Justin t208u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 6.

Do: exactly the PHASES phase 6 row. PUSH RULE (lesson from the 44/57/32 batch): push code only from a temp worktree off origin/main, no force, merging only this plan's additions into shared files (brain-ebay-pulse, brainLogCore.ts, brain.html, tabs.js, index.js, adminNav.js); never copy local checkout shared files over main. Every deployed backend change must also land on main; after the push confirm origin/main matches what was deployed. After close, release plan 60: set its phase 1 from `Waiting (after 37 Done)` to `Not started`, set its Status Active in its README and the three indexes, fast-forward Justin's local checkout to origin/main (keep never-push files), then run `next.ps1 -Send -Plan brain/60-ebay-label-cost-cut`.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/37-cashflow-forecast -Phase 6 -Status Done
No -Chain.
On hard failure mark Blocked without -Chain.
Then stop.
```
