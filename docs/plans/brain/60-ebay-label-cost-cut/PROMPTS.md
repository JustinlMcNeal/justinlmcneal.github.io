# KK Brain eBay label cost cut - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/ebay-label-cost-cut phase N`. Drafted 2026-12-15 (t209u), 6 phases.

**Owner approval:** Approved by Justin 2026-12-15 (t208u/t209u): full run incl. gated phases and capped live eBay writes for this plan's purpose. Auto-chain on, Auto-run-gated on. Customer email/SMS/push and spending still need his go.

Hard rules for every block: usage-lean (read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, this block, and files it edits). Never list or optimize anything with `ebay_do_not_list`; backorder or hack-order SKUs are KK site only; coins KK-0067, KK-0069 and the Lucky Set are frozen in every optimizer (read-only comparison only); no Apple or car logos, military coins or licensed characters. Every live eBay write is capped, logged in `brain_act_log` with undo, and tracked as a plan 45 experiment. No spend; no customer email, SMS or push. New crons use `x-cron-secret` auth. New views use `security_invoker`, revoke PUBLIC and anon, then GRANT SELECT (admin and service_role). New screens mount as sections in the existing Tools tab of brain.html with no new tab; no tabs.js, index.js or adminNav.js edit. SQL only via `node scripts/supabase/brain-exec-sql.mjs` (no `supabase db push`); no `supabase functions download` in the repo root; no Deno or `node:` imports under `supabase/functions/`; never print `bots.json` or `.env`. PUSH RULE (lesson from the 44/57/32 batch): push code only from a temp worktree off origin/main, no force, merging only this plan's additions into shared files (brain-ebay-pulse, brainLogCore.ts, brain.html); never copy local checkout shared files over main. Every deployed backend change must also land on main; after the push confirm origin/main matches what was deployed. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 - Promote + findings + rate check

```text
Do KK brain/ebay-label-cost-cut phase 1. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/60-ebay-label-cost-cut -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 - Label cost view + service picker module

```text
Do KK brain/ebay-label-cost-cut phase 2. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/60-ebay-label-cost-cut -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 - Weight backfill + pulse label_cost mode (dry)

```text
Do KK brain/ebay-label-cost-cut phase 3. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/60-ebay-label-cost-cut -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 - Label cost section in Tools + mount

```text
Do KK brain/ebay-label-cost-cut phase 4. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/60-ebay-label-cost-cut -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 - Apply, deploy, evidence + capped live shipping-service change (GATED)

```text
Do KK brain/ebay-label-cost-cut phase 5. SOLO. GATED: covered by Justin t208u/t209u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 5.

Do: exactly the PHASES phase 5 row.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/60-ebay-label-cost-cut -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 - Runbook, scoped push + close + release plan 61 (GATED)

```text
Do KK brain/ebay-label-cost-cut phase 6. SOLO. GATED: covered by Justin t208u/t209u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 6.

Do: exactly the PHASES phase 6 row. PUSH RULE: push from a temp worktree off origin/main, no force, merging only this plan's additions into shared files (brain-ebay-pulse, brainLogCore.ts, brain.html); never copy local shared files over main. Every deployed backend change must also be on main: after push, confirm origin/main files equal what was deployed.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/60-ebay-label-cost-cut -Phase 6 -Status Done
No -Chain.
On hard failure mark Blocked without -Chain.
Then stop.
```
