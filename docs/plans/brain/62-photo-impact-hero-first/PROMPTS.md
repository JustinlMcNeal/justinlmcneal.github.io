# KK Brain photo impact / hero-first — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/photo-impact-hero-first phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md` (or `01-foundation/DO-NOT-LIST.md`), this plan’s README and PHASES, and only the block below and the files it edits. Hard rules: real item photos only; reorder, crop, brighten or append unused real only; never generate; never touch frozen coins KK-0067, KK-0069 or the Lucky Set; respect do-not-list; backorder SKUs stay off marketplaces; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing uncommitted files and never delete them; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 6 need owner go or Auto-run-gated on. Mark Exit true only via `mark-phase.ps1`; on hard failure mark Blocked without `-Chain`. One phase per job, then stop.

## Phase 1 — Promote + findings

```text
Do KK brain/photo-impact-hero-first phase 1. SOLO.

Read: this plan's README Locked decisions and PHASES phase 1, plus docs/plans/roadmap.md, docs/plans/README.md, docs/plans/brain/README.md.

Do: exactly the PHASES phase 1 row (promote Active + Auto-chain on when starting; hard-stop if 51/44/45/61 not Done; write Phase 1 findings).

Exit when: the PHASES phase 1 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/62-photo-impact-hero-first -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 — Pure pick + edit + rest rules

```text
Do KK brain/photo-impact-hero-first phase 2. SOLO.

Read: this plan's README Locked decisions and PHASES phase 2.

Do: exactly the PHASES phase 2 row.

Exit when: the PHASES phase 2 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/62-photo-impact-hero-first -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 — Wire pick/write + optional view

```text
Do KK brain/photo-impact-hero-first phase 3. SOLO.

Read: this plan's README Locked decisions and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Exit when: the PHASES phase 3 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/62-photo-impact-hero-first -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 — Runbook + catalog notes

```text
Do KK brain/photo-impact-hero-first phase 4.

Read: this plan's README Locked decisions and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Exit when: the PHASES phase 4 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/62-photo-impact-hero-first -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 — Deploy + smoke (GATED)

```text
Do KK brain/photo-impact-hero-first phase 5. SOLO. GATED: run only with owner go or Auto-run-gated on.

Read: this plan's README Locked decisions and PHASES phase 5.

Do: exactly the PHASES phase 5 row. Evidence in EVIDENCE.md.

Exit when: the PHASES phase 5 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/62-photo-impact-hero-first -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 — Scoped push + close (GATED)

```text
Do KK brain/photo-impact-hero-first phase 6. SOLO. GATED: run only with owner go or Auto-run-gated on.

Read: this plan's README Locked decisions and PHASES phase 6, plus docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md.

Do: exactly the PHASES phase 6 row (temp worktree push, no force; Status Done on plan + three indexes + roadmap; Auto-chain off).

Exit when: the PHASES phase 6 Exit column is true.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/62-photo-impact-hero-first -Phase 6 -Status Done
On hard failure mark Blocked without -Chain.
Then stop. (no -Chain — last phase)
```
