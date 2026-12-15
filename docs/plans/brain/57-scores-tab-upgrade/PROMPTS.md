# KK Brain Performance tab (Scores upgrade) — prompts

Chat slug: `Do KK brain/scores-tab-upgrade phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and files it edits. Hard rules: no new score engine (reuse `mode:"score"` only); Approve/Deny only via existing confirm/dismiss/safe-act; never Approve on propose_only holds; never invent Amazon/Walmart/TikTok scores; no customer email or push; no spend; no new edge function name unless phase 9 must extend pulse in-place; no new eBay OAuth; never print `bots.json` or `.env`; no `supabase db push`; SQL only if phase 12 not Skipped via `brain-exec-sql.mjs`; push from temp worktree off `origin/main`, no force; keep `products.html` / `listingDraft.js` off main. Gated 9 and 14 need owner Auto-run-gated or explicit go. Mark Exit true only; Blocked without `-Chain` on hard failure. Evidence in `EVIDENCE.md`.

## Phase 1 — Promote + findings

```text
Do KK brain/scores-tab-upgrade phase 1.

Read: this plan's README locks and PHASES phase 1.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 — Rename Scores → Performance

```text
Do KK brain/scores-tab-upgrade phase 2. SOLO.

Read: this plan's README lock 1 and PHASES phase 2, plus brain.html / index.js tab wiring.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 — Dense collapsed row + thumbnail

```text
Do KK brain/scores-tab-upgrade phase 3. SOLO.

Read: this plan's README locks 2–3 and PHASES phase 3.

Do: exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 — Sort / filter / show excluded / platforms

```text
Do KK brain/scores-tab-upgrade phase 4. SOLO.

Read: this plan's README locks 4–6, 14–15 and PHASES phase 4.

Do: exactly the PHASES phase 4 row. Default worst scores first; Show excluded off by default.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 — Expand experiments + pending proposals

```text
Do KK brain/scores-tab-upgrade phase 5.

Read: this plan's README locks 5, 7 and PHASES phase 5.

Do: exactly the PHASES phase 5 row. One expand at a time.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 — Approve / Deny on proposals

```text
Do KK brain/scores-tab-upgrade phase 6. SOLO.

Read: this plan's README lock 8 and PHASES phase 6, plus plan 56 / crewMobile / adminNav confirm paths.

Do: exactly the PHASES phase 6 row. Reuse existing paths only.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 7 — Chart multi-line + 30/90/All

```text
Do KK brain/scores-tab-upgrade phase 7.

Read: this plan's README locks 10–11, phase 1 findings, and PHASES phase 7.

Do: exactly the PHASES phase 7 row. SVG multi-line; omit missing series.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 8 — Chart markers + Activity jump

```text
Do KK brain/scores-tab-upgrade phase 8. SOLO.

Read: this plan's README locks 12–13 and PHASES phase 8.

Do: exactly the PHASES phase 8 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 8 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 9 — Experiment-end → score job (GATED)

```text
Do KK brain/scores-tab-upgrade phase 9. SOLO.
Auto-run-gated: on only after owner turns Auto-run-gated on or explicitly approves deploy.

Read: this plan's README lock 9, phase 1 findings, and PHASES phase 9.

Do: exactly the PHASES phase 9 row. Reuse mode:"score" only.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 9 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 10 — Soft-refresh Performance (30s)

```text
Do KK brain/scores-tab-upgrade phase 10. SOLO.

Read: this plan's README lock 17 and PHASES phase 10; reuse plan 56 soft-refresh helper if present.

Do: exactly the PHASES phase 10 row. 30s soft-refetch; pause when hidden; no AI.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 10 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 11 — Polish 390px

```text
Do KK brain/scores-tab-upgrade phase 11. SOLO.

Read: this plan's PHASES phase 11.

Do: exactly the PHASES phase 11 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 11 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 12 — Selftest

```text
Do KK brain/scores-tab-upgrade phase 12.

Read: this plan's PHASES phase 12.

Do: exactly the PHASES phase 12 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 12 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 13 — Optional thin view

```text
Do KK brain/scores-tab-upgrade phase 13. SOLO.

Read: this plan's phase 1 findings and PHASES phase 13.

Do: exactly the PHASES phase 13 row. Skip if client-only.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 13 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 14 — Runbook

```text
Do KK brain/scores-tab-upgrade phase 14.

Read: this plan's PHASES phase 14.

Do: exactly the PHASES phase 14 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 14 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 15 — Push UI + close (GATED)

```text
Do KK brain/scores-tab-upgrade phase 15. SOLO.
Auto-run-gated: on only after owner turns Auto-run-gated on or explicitly approves this push.

Read: this plan's README and PHASES phase 15.

Do: exactly the PHASES phase 15 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/57-scores-tab-upgrade -Phase 15 -Status Done
No -Chain.
Then stop.
```
