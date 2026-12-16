# KK Brain true $2 profit floor — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/true-profit-floor phase N`.

Usage-lean: read `docs/plans/brain/01-foundation/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below. Hard rules: $2 hard floor after conservative landed cost, fees, ads, and label; never lower price because profit is thin; never touch do-not-list, frozen coins, or backorder; no manual one-listing repair; no customer email or push; no spend; no new Edge function; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; never delete uncommitted files; do not run beside plan 63 on `brain-ebay-pulse` or `brain-safe-act`. Gated phases 9–11 need owner go. Mark Exit true only; on failure mark Blocked without `-Chain` and stop. One phase per job.

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/true-profit-floor phase 1. SOLO chat.

Read: this plan's README + PHASES phase 1, docs/plans/brain/README.md, docs/plans/README.md, docs/plans/roadmap.md, plan 63 Status, and the floor callers named in PHASES.

Do: exactly the PHASES phase 1 row. Read-only findings. If the owner has not promoted this plan, leave indexes Not started.

Exit when: Phase 1 findings are in README and PHASES phase 1 is Done.
Do not: implement helpers; deploy; change a price.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 — Conservative floor helper

```text
Do KK brain/true-profit-floor phase 2.

Read: README Locked decisions; PHASES phase 2; supabase/functions/_shared/brainPriceFloor.ts; priceOfferOptimizeCore.ts minMarginUsd/hardFloorCents; order_line_cpi_usd rules.

Do: exactly the PHASES phase 2 row. Selftest scripts/brain/65-true-profit-floor-selftest.mjs must fail KK-0059 Yellow at $12.35 with $3.29 and $5.97.

Exit when: selftest exits 0; phase 2 Done.
Do not: wire live writers; deploy; change a listing.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 — Price and ads rules (solo)

```text
Do KK brain/true-profit-floor phase 3. SOLO chat.

Read: README Locked decisions; PHASES phase 3; priceOfferOptimizeCore.ts priceTarget and adDecision.

Do: exactly the PHASES phase 3 row.

Exit when: selftest exits 0; phase 3 Done.
Do not: call eBay; change a live listing.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 — Label-known eBay scoring

```text
Do KK brain/true-profit-floor phase 4.

Read: README Locked decisions; PHASES phase 4; brainExperiment.ts loadWindowOrders; brainExperimentCore.ts settled statuses; priceOfferOptimize.ts ebayProfitWindow and siteProfitWindow.

Do: exactly the PHASES phase 4 row. Prefer loader/filter changes. Write SQL only if phase 1 required it, header NOT APPLIED.

Exit when: selftest exits 0; any SQL remains unapplied; phase 4 Done.
Do not: apply SQL; change Orders KPI math unless findings required it.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 — Wire floor callers (solo)

```text
Do KK brain/true-profit-floor phase 5. SOLO chat.

Read: README Locked decisions; PHASES phase 5; the caller files phase 1 named.

Do: exactly the PHASES phase 5 row. Run the related existing selftests.

Exit when: named callers use the helper; related selftests exit 0; phase 5 Done.
Do not: deploy; write a live marketplace.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 — Nightly under-floor repair (solo)

```text
Do KK brain/true-profit-floor phase 6. SOLO chat.

Read: README Locked decisions; PHASES phase 6; priceOfferOptimizeNightly.ts; brain-ebay-pulse price_offer_optimize; brain-safe-act price_auto_apply.

Do: exactly the PHASES phase 6 row. Dry-run only.

Exit when: dry-run lists under-floor raises and unreachable skips; written 0; phase 6 Done.
Do not: live raise; add a cron unless phase 1 required one.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 7 — Dry floor audit (solo)

```text
Do KK brain/true-profit-floor phase 7. SOLO chat.

Read: README; PHASES phase 7; phase 1 findings.

Do: exactly the PHASES phase 7 row. Read-only SQL and local files only.

Exit when: FLOOR-AUDIT.md lists every active eBay SKU; EVIDENCE.md started; phase 7 Done.
Do not: marketplace writes; invent missing labels.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 8 — Runbook (solo)

```text
Do KK brain/true-profit-floor phase 8. SOLO chat.

Read: README Locked decisions; PHASES phase 8; docs/ops/price-ads-offer-optimizer.md as the runbook pattern.

Do: exactly the PHASES phase 8 row.

Exit when: docs/ops/true-profit-floor.md and this plan's RUNBOOK.md exist; phase 8 Done.
Do not: push; deploy.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 8 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 9 — Apply + deploy (GATED, solo)

```text
Do KK brain/true-profit-floor phase 9. SOLO chat. GATED: stop unless the owner gave go.

Read: PHASES phase 9; EVIDENCE.md; any 20270251 SQL if phase 4 wrote it.

Do: exactly the PHASES phase 9 row in order.

Exit when: deploy live; 401 holds; dry-run writes 0; phase 9 Done.
Do not: supabase db push; live unrestored raise; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 9 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 10 — Live smoke (GATED, solo)

```text
Do KK brain/true-profit-floor phase 10. SOLO chat. GATED: stop unless the owner gave go.

Read: PHASES phase 10; EVIDENCE.md; FLOOR-AUDIT.md.

Do: exactly the PHASES phase 10 row. Always restore any smoke write.

Exit when: smoke restored or skip recorded; KK-0059 and coins unchanged; phase 10 Done.
Do not: leave a smoke value live; touch coins or do-not-list; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 10 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 11 — Scoped push + close (GATED, solo)

```text
Do KK brain/true-profit-floor phase 11. SOLO chat. GATED: stop unless the owner gave go.

Read: PHASES phase 11; EVIDENCE.md; README; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.

Do: exactly the PHASES phase 11 row. Confirm every earlier PHASES row is Done. Push only named files from a temp worktree off origin/main, no force.

Exit when: only named files pushed; plan README + top index + domain index + roadmap Status Done (date); phase 11 Done with no -Chain.
Do not: force push; unrelated files; start another plan.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/65-true-profit-floor -Phase 11 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```

## Suggested first parallel set (after phase 1)

```text
Chat 1: Do KK brain/true-profit-floor phase 2
Chat 2: Do KK brain/true-profit-floor phase 4
```
