# KK Brain autonomous revive, qty fix, multi-buy and promo source — prompts

Chat slug: `Do KK brain/autonomous-revive-qty-promos phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: every automatic choice cites its data; keep caps, seasonal hold, frozen coins, DO-NOT-LIST and backorder exclusions; lower qty only; multi-buy and fire sales within caps and floors, logged with undo; propose-end stays a proposal; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 6 wait for Justin's go unless Auto-run-gated is on. Mark Exit true only; on failure mark Blocked without `-Chain`.
## Phase 1 — Promote + findings

```text
Do KK brain/autonomous-revive-qty-promos phase 1.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 1, plus only the files that phase edits.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 2 — Revive autonomous + one bell item per SKU

```text
Do KK brain/autonomous-revive-qty-promos phase 2.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 2, plus only the files that phase edits.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 3 — eBay qty lower + multi-buy

```text
Do KK brain/autonomous-revive-qty-promos phase 3.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 3, plus only the files that phase edits.

Do: exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 4 — Promo audit (read-only)

```text
Do KK brain/autonomous-revive-qty-promos phase 4.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 4, plus only the files that phase edits.

Do: exactly the PHASES phase 4 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 5 — Promo merge + automatic fire sales (GATED)

```text
Do KK brain/autonomous-revive-qty-promos phase 5. SOLO. Gated on Justin's merge decision.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 5, plus only the files that phase edits.

Do: exactly the PHASES phase 5 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 6 — Apply, deploy, prove, push + close (GATED)

```text
Do KK brain/autonomous-revive-qty-promos phase 6. SOLO.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 6, plus only the files that phase edits.

Do: exactly the PHASES phase 6 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```
