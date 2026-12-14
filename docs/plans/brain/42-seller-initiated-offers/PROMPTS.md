# KK Brain seller-initiated offers — prompts

Chat slug: `Do KK brain/seller-initiated-offers phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: never touch do-not-list items; backorder SKUs stay site-only; frozen coin listings KK-0067, KK-0069, KK-0067-0069B; offer price at or above plan 54's hard floor; respect eBay offer limits and frequency; skip SKUs with open plan 49/54 experiments; daily cap; no customer email or push outside eBay's offer feature; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; new crons use `x-cron-secret`; back up before editing uncommitted files and never delete them; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 6 are owner-approved (t182u); run them. Mark Exit true only; on failure mark Blocked without `-Chain`. Evidence in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/seller-initiated-offers phase 1.

Read: README; PHASES phase 1.

Do: Do exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/42-seller-initiated-offers -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema, pure rules, Negotiation client

```text
Do KK brain/seller-initiated-offers phase 2.

Read: README Locked decisions; PHASES phase 2; _shared/priceOfferOptimizeCore.ts floor; _shared/brainPriceFloor.ts.

Do: Do exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/42-seller-initiated-offers -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Modes, tick, cron, runbook

```text
Do KK brain/seller-initiated-offers phase 3.

Read: README Locked decisions; PHASES phase 3; brain-safe-act price_auto_apply as auth pattern; plan 54 cron SQL as x-cron-secret pattern.

Do: Do exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/42-seller-initiated-offers -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Judge outcomes

```text
Do KK brain/seller-initiated-offers phase 4.

Read: README Locked decisions (Judge, Health); PHASES phase 4.

Do: Do exactly the PHASES phase 4 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/42-seller-initiated-offers -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Apply, deploy, live smoke, arm (GATED, auto-approved)

```text
Do KK brain/seller-initiated-offers phase 5.

Read: PHASES phase 5; EVIDENCE.md.

Do: Do exactly the PHASES phase 5 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/42-seller-initiated-offers -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Push + close (GATED, auto-approved)

```text
Do KK brain/seller-initiated-offers phase 6.

Read: PHASES phase 6; EVIDENCE.md.

Do: Do exactly the PHASES phase 6 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/42-seller-initiated-offers -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
