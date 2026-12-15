# KK Brain market intel — prompts

Chat slug: `Do KK brain/market-intel phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: approved sources and official APIs only; no scraping of eBay, Seller Hub or Terapeak pages; no Apify; no automatic price or listing changes, gaps are proposals only; respect do-not-list; never target frozen coins KK-0067, KK-0069 or the Lucky Set with a proposal; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing uncommitted files and never delete them; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 6 are owner-approved (t183u); run them. Mark Exit true only; on failure mark Blocked without `-Chain`. Evidence in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/market-intel phase 1.

Read: this plan's README Locked decisions and PHASES phase 1, plus only the files that phase edits.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Policy, schema and SQL checks

```text
Do KK brain/market-intel phase 2.

Read: this plan's README Locked decisions and PHASES phase 2, plus only the files that phase edits.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Views, ingest/void and gap proposals

```text
Do KK brain/market-intel phase 3.

Read: this plan's README Locked decisions and PHASES phase 3, plus only the files that phase edits.

Do: exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Phone screen, mount, runbook

```text
Do KK brain/market-intel phase 4.

Read: this plan's README Locked decisions and PHASES phase 4, plus only the files that phase edits.

Do: exactly the PHASES phase 4 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Apply, deploy, live paste proof (GATED, auto-approved)

```text
Do KK brain/market-intel phase 5.

Read: this plan's README Locked decisions and PHASES phase 5, plus only the files that phase edits.

Do: exactly the PHASES phase 5 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Push + close (GATED, auto-approved)

```text
Do KK brain/market-intel phase 6.

Read: this plan's README Locked decisions and PHASES phase 6, plus only the files that phase edits.

Do: exactly the PHASES phase 6 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/33-market-intel -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
