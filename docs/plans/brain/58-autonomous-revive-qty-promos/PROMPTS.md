# KK Brain autonomous revive, qty fix, multi-buy and promo source — prompts

Chat slug: `Do KK brain/autonomous-revive-qty-promos phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: every automatic choice cites its data; keep caps, seasonal hold, frozen coins, DO-NOT-LIST and backorder exclusions; lower qty only; multi-buy: Brain picks tier and % per SKU from data, no nightly cap, one active change per SKU, 20% control holdback, plan 45 experiment per SKU, floor-checked, logged with undo; fire sales: at most 2 active, 20% / 14 days, 0 site sales in 30 days + plenty of stock, never stacked, campaign tag for plan 59; propose-end stays a proposal; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 6 are owner-approved (t197u, Auto-run-gated on); phase 5 merge decision is answered: `promotions` is the source of truth, `promotions.html` stays the manual page, Brain fire sales tagged `FIRE-` show read-only there. Mark Exit true only; on failure mark Blocked without `-Chain`.
## Phase 1 — Promote + findings

Decisions: dismiss the stale 2026-12-09 "Brain kill switch tripped: acts paused" bell item only if `acts_enabled` is true.

```text
Do KK brain/autonomous-revive-qty-promos phase 1.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 1, plus only the files that phase edits.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 2 — Revive autonomous + one bell item per SKU

Decisions: revive is fully autonomous; only propose-end stays a suggestion.

```text
Do KK brain/autonomous-revive-qty-promos phase 2.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 2, plus only the files that phase edits.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/58-autonomous-revive-qty-promos -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 3 — eBay qty lower + multi-buy

Decisions: no fixed multi-buy tier; Brain picks tier and % per SKU from plan 33 competitor volume pricing (when available), margin room above the plan 54 floor, sell-through, watchers and stock. No nightly cap; one active change per SKU; 20% eligible SKUs held back as control; each SKU a plan 45 experiment.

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

Decisions: promotions.html stays manual; Brain fire sales write `promotions` tagged `FIRE-`, read-only there; max 2 active, 20% / 14 days, 0 site sales in 30 days and plenty of stock, never stacked, nullable campaign_id / campaign tag.

```text
Do KK brain/autonomous-revive-qty-promos phase 5. SOLO. Merge decision answered (t197u).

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
