# KK Brain eBay order and finance sync — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/ebay-order-finance-sync phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below. Hard rules: DO-NOT-LIST and site-only backorder SKUs never reach eBay; no customer email or push; no spend; no secrets, cron commands or buyer names in output; never open `bots.json` or `.env`; no `supabase db push`; no `functions download` in the repo root; no `node:*` imports under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; deploy with `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq` keeping each function's JWT setting (`--use-api` on 502); push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Do not edit plan 48 or 52 files or crons 113, 114, 115. Gated phases 6, 7, 8 are owner-approved (t179u, 2026-12-13); run them. Mark Exit true only; on failure mark Blocked without `-Chain` and stop. Evidence goes in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/ebay-order-finance-sync phase 1. SOLO.

Read: README; PHASES phase 1.

Do: Do exactly the PHASES phase 1 row. Read-only except README findings and indexes.

Exit when: findings in README; indexes Active; phase 1 Done.
Do not: apply SQL; deploy; call eBay.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema + SQL checks

```text
Do KK brain/ebay-order-finance-sync phase 2. SOLO.

Read: README Locked decisions; PHASES phase 2; current v_ebay_order_profit definition (read-only query); supabase/migrations/20270233_sale_channel_qty_sync.sql for lock and RLS patterns.

Do: Do exactly the PHASES phase 2 row. Confirm prefix 20270232 is free.

Exit when: migration and three SQL scripts exist, header NOT APPLIED, check SQL has no writes; phase 2 Done.
Do not: apply SQL; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Pure helpers

```text
Do KK brain/ebay-order-finance-sync phase 3. SOLO.

Read: README Locked decisions; PHASES phase 3.

Do: Do exactly the PHASES phase 3 row.

Exit when: node scripts/brain/47-ebay-order-finance-sync-selftest.mjs exits 0; phase 3 Done.
Do not: call eBay.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Order sync + fast poll

```text
Do KK brain/ebay-order-finance-sync phase 4. SOLO.

Read: README Locked decisions (Fast poll, Plan 48 handoff, Lock, Retries); PHASES phase 4; supabase/functions/ebay-sync-orders/index.ts; _shared/ebayOrderCancelAware.ts; _shared/ebaySyncCore.ts; supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql as cron pattern.

Do: Do exactly the PHASES phase 4 row. Keep the plan 48 sale-hold enqueue path unchanged. Type-strip and syntax check edited TS.

Exit when: source matches; selftests exit 0; phase 4 Done.
Do not: deploy; schedule; edit plan 48 files.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Finance, follow-on, webhook, settings, runbook

```text
Do KK brain/ebay-order-finance-sync phase 5. SOLO.

Read: README Locked decisions; PHASES phase 5; supabase/functions/ebay-sync-finances/index.ts; supabase/functions/ebay-webhook/index.ts; pages/admin/settings.html eBay buttons; js/admin/lineItemsOrders/ebayOrderSync.js; js/admin/brain/crewAutomations.js.

Do: Do exactly the PHASES phase 5 row. Keep the secret placeholder in cron files.

Exit when: sources match; node --check passes on both JS files; selftests exit 0; phase 5 Done.
Do not: deploy; apply; push.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Apply + deploy + schedule (GATED, auto-approved)

```text
Do KK brain/ebay-order-finance-sync phase 6. SOLO.

Read: PHASES phase 6; migration and selftest SQL; EVIDENCE.md.

Do: Do exactly the PHASES phase 6 row in order.

Exit when: migration applied; selftest and RLS passed; 401 holds; crons as planned and 113/114/115 unchanged; evidence updated; phase 6 Done.
Do not: supabase db push; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 7 — Live proof (GATED, auto-approved)

```text
Do KK brain/ebay-order-finance-sync phase 7. SOLO.

Read: PHASES phase 7; EVIDENCE.md.

Do: Do exactly the PHASES phase 7 row. Use the service role from the local environment without printing it.

Exit when: poll runs logged; finance after orders proven; counts recorded; phase 7 Done.
Do not: change listings, prices or quantities by hand; print secrets or buyer data.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 8 — Push + close (GATED, auto-approved)

```text
Do KK brain/ebay-order-finance-sync phase 8. SOLO.

Read: PHASES phase 8; EVIDENCE.md; README.

Do: Do exactly the PHASES phase 8 row. Copy named files into a temp worktree off origin/main, commit, push HEAD:main without force, record the hash, verify deployed sources match main.

Exit when: only named files pushed; four Status values Done; phase 8 Done with no -Chain.
Do not: push unrelated files; force push; start another plan.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/47-ebay-order-finance-sync -Phase 8 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
