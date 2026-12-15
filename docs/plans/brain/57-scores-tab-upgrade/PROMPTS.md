# KK Brain Performance tab (Scores upgrade) - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/scores-tab-upgrade phase N`. Trimmed to 6 phases on 2026-12-14 (t201u).

**Owner approval:** Justin approved full run 2026-12-14 (t201u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

Hard rules for every block: usage-lean (read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, this block, and files it edits). UI only, on top of plan 56. No migration, no edge deploy, no new score engine. Approve/Deny only via existing confirm/dismiss/safe-act. No customer email/SMS or push; no spend; never print `bots.json` or `.env`; no `supabase db push`; no `supabase functions download` in the repo root; SQL only via `node scripts/supabase/brain-exec-sql.mjs`; push only from a temp worktree off `origin/main`, no force; keep `products.html`/`listingDraft.js` and personal files off main. DO-NOT-LIST, backorder/hack-order SKUs and frozen coins KK-0067, KK-0069, KK-0067-0069B stay off marketplace writes. No Deno or `node:` imports under `supabase/functions/`. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 - Promote + findings

```text
Do KK brain/scores-tab-upgrade phase 1. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 - Rename Performance + dense rows + sort/filter

```text
Do KK brain/scores-tab-upgrade phase 2. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 - Expand: experiments, proposals, Approve/Deny

```text
Do KK brain/scores-tab-upgrade phase 3. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 - Chart: multi-line, 30/90/All, markers, Activity jump

```text
Do KK brain/scores-tab-upgrade phase 4. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 - Soft-refresh, 390px polish, selftest

```text
Do KK brain/scores-tab-upgrade phase 5. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 5.

Do: exactly the PHASES phase 5 row.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 - Runbook, scoped push UI + close (GATED)

```text
Do KK brain/scores-tab-upgrade phase 6. SOLO. GATED: covered by Justin t201u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 6.

Do: exactly the PHASES phase 6 row.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 6 -Status Done
No -Chain.
On hard failure mark Blocked without -Chain.
Then stop.
```
