# KK Brain traffic and impressions - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/traffic-impressions phase N`. Trimmed to 6 phases on 2026-12-14 (t201u).

**Owner approval:** Justin approved full run 2026-12-14 (t201u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

Hard rules for every block: usage-lean (read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, this block, and files it edits). Reuse existing eBay OAuth scopes only (`sell.analytics.readonly`); a scope error is stored as `scope_missing` and never adds scopes. If a new scope is needed, record a needs-Justin item and stop. Phase 1 waits until plans 32 and 57 are Done. No customer email/SMS or push; no spend; never print `bots.json` or `.env`; no `supabase db push`; no `supabase functions download` in the repo root; SQL only via `node scripts/supabase/brain-exec-sql.mjs`; push only from a temp worktree off `origin/main`, no force; keep `products.html`/`listingDraft.js` and personal files off main. DO-NOT-LIST, backorder/hack-order SKUs and frozen coins KK-0067, KK-0069, KK-0067-0069B stay off marketplace writes. No Deno or `node:` imports under `supabase/functions/`. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 - Promote + findings

```text
Do KK brain/traffic-impressions phase 1. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 - Schema, SQL checks, traffic parser

```text
Do KK brain/traffic-impressions phase 2. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 - Traffic import mode + cron files

```text
Do KK brain/traffic-impressions phase 3. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 - Storefront tracker + Traffic section

```text
Do KK brain/traffic-impressions phase 4. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 - Score use + offline proof + runbook

```text
Do KK brain/traffic-impressions phase 5. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 5.

Do: exactly the PHASES phase 5 row.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 - Apply, deploy, first read, push, score, cron, close (GATED)

```text
Do KK brain/traffic-impressions phase 6. SOLO. GATED: covered by Justin t201u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 6.

Do: exactly the PHASES phase 6 row.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/44-traffic-impressions -Phase 6 -Status Done
No -Chain.
On hard failure mark Blocked without -Chain.
Push safeguard: push only from a temp worktree off origin/main, no force; never copy local brain.html/index.js/tabs.js over main; merge only the Traffic additions (see PHASES phase 6 PUSH SAFEGUARD).
Then stop.
```
