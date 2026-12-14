# KK Brain title and listing text optimizer — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/listing-text-optimizer phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below. Hard rules: never touch a do-not-list (`ebay_do_not_list`) item; backorder SKUs stay site-only; rewritten text must pass IP/VeRO checks (no brand or licensed-character names, no "genuine Apple"/Apple logo, car brands, military terms), no keyword stuffing or eBay policy violations, titles 80 characters or fewer, text accurate to the item; limit revisions per listing; judge on profit and revert losers; no customer email or push; no spend; never print or open `bots.json` or `.env`; no `supabase db push`; no `node:*` imports under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; deploy with `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq` keeping each function's JWT setting (`--use-api` on 502); new crons use the `x-cron-secret` header, not the service key; never delete uncommitted files (back up first); push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 6, 7, 8 are owner-approved (t179u, 2026-12-13); run them. Mark Exit true only; on failure mark Blocked without `-Chain` and stop. Evidence goes in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/listing-text-optimizer phase 1. SOLO.

Read: README; PHASES phase 1.

Do: Do exactly the PHASES phase 1 row. Read-only except README findings and indexes.

Exit when: findings in README; indexes Active; phase 1 Done.
Do not: apply SQL; deploy; write a listing.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema + SQL checks

```text
Do KK brain/listing-text-optimizer phase 2. SOLO.

Read: README Locked decisions; PHASES phase 2; supabase/migrations/20270237_listing_create_after_receive.sql for RLS patterns.

Do: Do exactly the PHASES phase 2 row. Confirm prefix 20270234 is free.

Exit when: migration and three SQL scripts exist, header NOT APPLIED, check SQL has no writes; phase 2 Done.
Do not: apply SQL; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Pure rules

```text
Do KK brain/listing-text-optimizer phase 3. SOLO.

Read: README Locked decisions (Validation, Eligible, Champion, Challenger); PHASES phase 3; _shared/brainListingGuard.ts; _shared/listingCreateAfterReceiveCore.ts matchIpRisk; _shared/brainListingDraft.ts.

Do: Do exactly the PHASES phase 3 row.

Exit when: node scripts/brain/49-listing-text-optimizer-selftest.mjs exits 0; phase 3 Done.
Do not: call eBay or a model.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Draft, guards, auto write, restore

```text
Do KK brain/listing-text-optimizer phase 4. SOLO.

Read: README Locked decisions; PHASES phase 4; supabase/functions/brain-safe-act/index.ts listing_preview/confirm/undo and listing_create_auto sections; _shared/brainExperiment.ts; _shared/listingTextOptimizeCore.ts.

Do: Do exactly the PHASES phase 4 row. Type-strip and syntax check edited TS; run existing listing selftests that cover listing_confirm.

Exit when: selftests and syntax checks pass; phase 4 Done.
Do not: deploy; write a live listing; change the manual path.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Nightly mode, cron, catalog, runbook

```text
Do KK brain/listing-text-optimizer phase 5. SOLO.

Read: README Locked decisions (Cron, Host, Health); PHASES phase 5; brain-ebay-pulse listing_create_after_receive mode as pattern; supabase/SETUP_EBAY_ORDER_POLL_CRON.sql as cron-secret pattern; js/admin/brain/crewAutomations.js.

Do: Do exactly the PHASES phase 5 row. Keep placeholders only in cron files.

Exit when: mode and cron files exist; node --check passes; selftests pass; setup files show x-cron-secret placeholder; phase 5 Done.
Do not: arm cron; deploy; push.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Apply + deploy + schedule (GATED, auto-approved)

```text
Do KK brain/listing-text-optimizer phase 6. SOLO.

Read: PHASES phase 6; migration and selftest SQL; EVIDENCE.md.

Do: Do exactly the PHASES phase 6 row in order.

Exit when: migration applied; selftest and RLS passed; 401 holds; dry run writes nothing; phase 6 Done.
Do not: supabase db push; arm cron; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 7 — Live smoke + arm (GATED, auto-approved)

```text
Do KK brain/listing-text-optimizer phase 7. SOLO.

Read: PHASES phase 7; EVIDENCE.md.

Do: Do exactly the PHASES phase 7 row. Pick the SKU yourself. Always restore the original text, even if a later step fails.

Exit when: listing changed and restored; flag true; cron active with x-cron-secret; phase 7 Done.
Do not: touch a DNL or backorder SKU; leave smoke text live; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 8 — Push + close (GATED, auto-approved)

```text
Do KK brain/listing-text-optimizer phase 8. SOLO.

Read: PHASES phase 8; EVIDENCE.md; README.

Do: Do exactly the PHASES phase 8 row. Copy named files into a temp worktree off origin/main, commit, push HEAD:main without force, record the hash.

Exit when: only named files pushed; four Status values Done; phase 8 Done with no -Chain.
Do not: push unrelated files; force push; delete uncommitted files; start another plan.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/49-listing-text-optimizer -Phase 8 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
