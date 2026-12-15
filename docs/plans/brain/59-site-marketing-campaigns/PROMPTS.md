# KK Brain site marketing campaigns — prompts

Chat slug: `Do KK brain/site-marketing-campaigns phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: no customer SMS or email without Justin's explicit go for each campaign; customer-send phases are always gated on him; only active consented contacts with an opt-in log; respect STOP and quiet hours; counts only, never print phone numbers; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Mark Exit true only; on failure mark Blocked without `-Chain`.
## Phase 1 — Promote + findings

```text
Do KK brain/site-marketing-campaigns phase 1.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 1, plus only the files that phase edits.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/59-site-marketing-campaigns -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 2 — Campaign record + consent gaps

```text
Do KK brain/site-marketing-campaigns phase 2.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 2, plus only the files that phase edits.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/59-site-marketing-campaigns -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 3 — Lift measurement + Activity copy

```text
Do KK brain/site-marketing-campaigns phase 3.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 3, plus only the files that phase edits.

Do: exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/59-site-marketing-campaigns -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 4 — Campaign draft + send path (GATED)

```text
Do KK brain/site-marketing-campaigns phase 4. SOLO. Always gated: no customer send without Justin's explicit go for that campaign.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 4, plus only the files that phase edits.

Do: exactly the PHASES phase 4 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/59-site-marketing-campaigns -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 5 — Apply + deploy + proofs

```text
Do KK brain/site-marketing-campaigns phase 5.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 5, plus only the files that phase edits.

Do: exactly the PHASES phase 5 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/59-site-marketing-campaigns -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```
## Phase 6 — Push + close (GATED)

```text
Do KK brain/site-marketing-campaigns phase 6. SOLO.

Read: docs/plans/brain/DO-NOT-LIST.md, this plan's README and PHASES phase 6, plus only the files that phase edits.

Do: exactly the PHASES phase 6 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/59-site-marketing-campaigns -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```
