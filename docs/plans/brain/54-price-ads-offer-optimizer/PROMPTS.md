# KK Brain price, ads, and Best Offer optimizer — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/price-ads-offer-optimizer phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below. Hard rules: never touch a do-not-list item; skip backorder SKUs; hard price floor of landed + all fees (eBay FVF, ad rate, shipping and label) + minimum margin, never at a loss; max ad rate 10% and capped total ad exposure; one change per lever per listing per 14 days; judge on true profit and revert losers; eBay changes never touch the KK site price; never run a text test (plan 49) and a price, ad or offer test on the same listing at once; never change the protected coin campaigns 4743005716017, 4742943564017, 4813202156017 or promotions 1616568917307, 1616568972607; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` imports under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; deploy with `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq` keeping each function's JWT setting (`--use-api` on 502); new crons use the `x-cron-secret` header; never delete uncommitted files (back up first); push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 6, 7, 8 are owner-approved (t179u, 2026-12-13); run them. Mark Exit true only; on failure mark Blocked without `-Chain` and stop. Evidence goes in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/price-ads-offer-optimizer phase 1. SOLO.

Read: README; PHASES phase 1.

Do: Do exactly the PHASES phase 1 row. Read-only except README findings and indexes.

Exit when: findings in README; indexes Active; phase 1 Done.
Do not: apply SQL; deploy; change a price.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema + SQL checks

```text
Do KK brain/price-ads-offer-optimizer phase 2. SOLO.

Read: README Locked decisions; PHASES phase 2; supabase/migrations/20270234_listing_text_optimizer.sql for table and RLS patterns.

Do: Do exactly the PHASES phase 2 row. Confirm prefix 20270239 is free.

Exit when: migration and three SQL scripts exist, header NOT APPLIED, check SQL has no writes; phase 2 Done.
Do not: apply SQL; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Pure rules

```text
Do KK brain/price-ads-offer-optimizer phase 3. SOLO.

Read: README Locked decisions; PHASES phase 3; _shared/brainPriceFloor.ts.

Do: Do exactly the PHASES phase 3 row.

Exit when: node scripts/brain/54-price-ads-offer-optimizer-selftest.mjs exits 0; phase 3 Done.
Do not: call eBay or a model.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Auto write, restore, judge

```text
Do KK brain/price-ads-offer-optimizer phase 4. SOLO.

Read: README Locked decisions; PHASES phase 4; brain-safe-act price_preview/confirm/undo and listing_auto sections; _shared/brainPriceAct.ts; _shared/brainAdsOfferDraft.ts; _shared/brainExperiment.ts.

Do: Do exactly the PHASES phase 4 row. Type-strip and syntax check edited TS; run plan 16 and plan 49 selftests that cover shared price and text paths.

Exit when: selftests and syntax checks pass; phase 4 Done.
Do not: deploy; change a live price; change the manual path.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Nightly mode, cron, catalog, runbook

```text
Do KK brain/price-ads-offer-optimizer phase 5. SOLO.

Read: README Locked decisions (Cron, Host, Health); PHASES phase 5; brain-ebay-pulse listing_text_optimize mode as pattern; plan 49 cron SQL as x-cron-secret pattern; js/admin/brain/crewAutomations.js.

Do: Do exactly the PHASES phase 5 row. Placeholders only in cron files.

Exit when: mode and cron files exist; node --check passes; selftests pass; phase 5 Done.
Do not: arm cron; deploy; push.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Apply + deploy + schedule (GATED, auto-approved)

```text
Do KK brain/price-ads-offer-optimizer phase 6. SOLO.

Read: PHASES phase 6; migration and selftest SQL; EVIDENCE.md.

Do: Do exactly the PHASES phase 6 row in order.

Exit when: migration applied; selftest and RLS passed; 401 holds; dry run writes nothing; phase 6 Done.
Do not: supabase db push; arm cron; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 7 — Live smoke + arm (GATED, auto-approved)

```text
Do KK brain/price-ads-offer-optimizer phase 7. SOLO.

Read: PHASES phase 7; EVIDENCE.md.

Do: Do exactly the PHASES phase 7 row. Pick the SKU yourself. Always restore the original value, even if a later step fails.

Exit when: price changed and restored; site price untouched; protected promos unchanged; flags and cron recorded; phase 7 Done.
Do not: touch protected promos, DNL or backorder SKUs; leave smoke value live; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 8 — Push + close (GATED, auto-approved)

```text
Do KK brain/price-ads-offer-optimizer phase 8. SOLO.

Read: PHASES phase 8; EVIDENCE.md; README.

Do: Do exactly the PHASES phase 8 row. Copy named files into a temp worktree off origin/main, commit, push HEAD:main without force, record the hash.

Exit when: only named files pushed; four Status values Done; phase 8 Done with no -Chain.
Do not: push unrelated files; force push; delete uncommitted files; start another plan.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/54-price-ads-offer-optimizer -Phase 8 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
