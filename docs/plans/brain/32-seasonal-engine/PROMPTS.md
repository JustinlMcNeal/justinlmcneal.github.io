# KK Brain seasonal engine - prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/32-seasonal-engine phase N`. Trimmed to 6 phases on 2026-12-14 (t201u).

**Owner approval:** Justin approved full run 2026-12-14 (t201u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

Hard rules for every block: usage-lean (read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, this block, and files it edits). Plan 32 provides `v_brain_sku_in_season` for plan 50 revive. Season tilts may apply only through existing autonomous optimizers, data-backed and capped; parcel and restock stay proposals. Do not edit brain.html, index.js or tabs.js. No customer email/SMS or push; no spend; never print `bots.json` or `.env`; no `supabase db push`; no `supabase functions download` in the repo root; SQL only via `node scripts/supabase/brain-exec-sql.mjs`; push only from a temp worktree off `origin/main`, no force; keep `products.html`/`listingDraft.js` and personal files off main. DO-NOT-LIST, backorder/hack-order SKUs and frozen coins KK-0067, KK-0069, KK-0067-0069B stay off marketplace writes. No Deno or `node:` imports under `supabase/functions/`. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 - Promote + findings

```text
Do KK brain/32-seasonal-engine phase 1. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 - Season schema, seed, views incl. v_brain_sku_in_season

```text
Do KK brain/32-seasonal-engine phase 2. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 - Season module, proposals, pulse scan + calendar

```text
Do KK brain/32-seasonal-engine phase 3. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 - Capped data-backed season tilts via existing optimizers

```text
Do KK brain/32-seasonal-engine phase 4. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 - Phone calendar + bell deep link

```text
Do KK brain/32-seasonal-engine phase 5. SOLO.

Read: this plan's README (locks and approval) and PHASES phase 5.

Do: exactly the PHASES phase 5 row.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 - Apply, deploy, live evidence, push + close (GATED)

```text
Do KK brain/32-seasonal-engine phase 6. SOLO. GATED: covered by Justin t201u approval and Auto-run-gated on.

Read: this plan's README (locks and approval) and PHASES phase 6.

Do: exactly the PHASES phase 6 row.

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/32-seasonal-engine -Phase 6 -Status Done
No -Chain.
On hard failure mark Blocked without -Chain.
Then stop.
```
