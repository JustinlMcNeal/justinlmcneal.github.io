# KK Brain bundle listing create — prompts

Chat slug: `Do KK brain/bundle-listing-create phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: real item photos only; every bundle priced above the plan 54 floor summed across its members; never bundle frozen coins KK-0067, KK-0069 or the Lucky Set, DO-NOT-LIST or backorder SKUs; no VeRO-risk licensed characters; keep bundle stock tied to members through plan 48 sync; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing uncommitted files and never delete them; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 6 are owner-approved (t183u); run them. Mark Exit true only; on failure mark Blocked without `-Chain`. Evidence in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/bundle-listing-create phase 1.

Read: this plan's README Locked decisions and PHASES phase 1, plus only the files that phase edits.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/53-bundle-listing-create -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema and SQL checks

```text
Do KK brain/bundle-listing-create phase 2.

Read: this plan's README Locked decisions and PHASES phase 2, plus only the files that phase edits.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/53-bundle-listing-create -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Pure pack rules

```text
Do KK brain/bundle-listing-create phase 3.

Read: this plan's README Locked decisions and PHASES phase 3, plus only the files that phase edits.

Do: exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/53-bundle-listing-create -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Shell, publish, holds, nightly, catalog, runbook

```text
Do KK brain/bundle-listing-create phase 4.

Read: this plan's README Locked decisions and PHASES phase 4, plus only the files that phase edits.

Do: exactly the PHASES phase 4 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/53-bundle-listing-create -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Apply, deploy, smoke, arm (GATED, auto-approved)

```text
Do KK brain/bundle-listing-create phase 5.

Read: this plan's README Locked decisions and PHASES phase 5, plus only the files that phase edits.

Do: exactly the PHASES phase 5 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/53-bundle-listing-create -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Push + close (GATED, auto-approved)

```text
Do KK brain/bundle-listing-create phase 6.

Read: this plan's README Locked decisions and PHASES phase 6, plus only the files that phase edits.

Do: exactly the PHASES phase 6 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/53-bundle-listing-create -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
