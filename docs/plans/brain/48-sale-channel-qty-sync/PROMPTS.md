# KK Brain sale channel qty sync — prompts

**Every** PHASES row has a paste-ready block. Chat slug: `Do KK brain/sale-channel-qty-sync phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below. Hard rules: DO-NOT-LIST (`ebay_do_not_list`) and site-only backorder SKUs are never listed, raised or pushed to eBay or Amazon; no customer email or push; no spend; no secrets or buyer names in output; never open `bots.json` or `.env`; no `supabase db push`; no `functions download` in the repo root; no `node:*` imports under `supabase/functions`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; deploy with `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (`--use-api` on 502); push only from a temp worktree off `origin/main`, no force. Gated phases 6, 7, 8 are owner-approved (t176u, 2026-12-13); run them. Mark Exit true only; failures: mark Blocked without `-Chain` and stop. Evidence goes in `EVIDENCE.md`.
## Phase 1 — Promote + findings

```text
Do KK brain/sale-channel-qty-sync phase 1. SOLO.

Read: README (Locked decisions) and PHASES phase 1; plan 04 and 30 Status; the sale sync files listed in PHASES phase 1; plan 47 README Shared files.

Do: Do exactly the PHASES phase 1 row. Read-only except README "Phase 1 findings", the three indexes and the roadmap (Active, Auto-chain on, Auto-run-gated on).

Exit when: findings are in the README; indexes Active; phase 1 Done.
Do not: apply SQL; deploy; write a listing quantity; print secrets.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 2 — Schema + SQL checks

```text
Do KK brain/sale-channel-qty-sync phase 2. SOLO.

Read: README Locked decisions; PHASES phase 2; supabase/migrations/20261028_inventory_phase061b2_sale_sync_queue.sql; v_inventory_channel_sync_candidates and v_brain_qty_raise_candidates definitions (read-only query); the plan 30 migration 20270217 for the is_admin() view gate pattern.

Do: Do exactly the PHASES phase 2 row. Check migration prefix 20270233 is free. Dry-run the SQL only through the rolled-back selftest in phase 6, not now.

Exit when: the three SQL scripts and the migration exist, header NOT APPLIED, check SQL has no writes; phase 2 Done.
Do not: apply the migration; add an Edge function.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 3 — Pure core

```text
Do KK brain/sale-channel-qty-sync phase 3. SOLO.

Read: README Locked decisions; PHASES phase 3; supabase/functions/_shared/saleChannelSyncTypes.ts.

Do: Do exactly the PHASES phase 3 row. Pure TS, no Deno/URL/node: imports. Cover every case named in the row.

Exit when: node scripts/brain/48-sale-channel-qty-sync-selftest.mjs exits 0; phase 3 Done.
Do not: call eBay or Amazon.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 4 — Worker + targets

```text
Do KK brain/sale-channel-qty-sync phase 4. SOLO.

Read: README Locked decisions; PHASES phase 4; the saleChannelSync*.ts files, saleSyncQueue.ts, process-sale-channel-sync-queue/index.ts, _shared/brainLog.ts, siteBackorderGuard.ts and ebayDoNotList.ts.

Do: Do exactly the PHASES phase 4 row. Keep guards: do-not-list skip, ended-listing manual skip, site-only backorder guard, Amazon FBA skip, virtual-bundle fan-out. Lowers are never capped or flag-gated; raises obey the raise guard and cap. A failed health-note write must not change a job result. Type-strip and node --check the edited TS.

Exit when: selftest exits 0; syntax checks pass; no new Edge function; phase 4 Done.
Do not: deploy; write a listing; touch brain-safe-act.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 5 — Cron + catalog + runbook

```text
Do KK brain/sale-channel-qty-sync phase 5. SOLO.

Read: README Locked decisions (Cron); PHASES phase 5; supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql; scripts/supabase/schedule-sale-channel-sync-cron.mjs; restore-pg-cron-jobs.mjs; recover-after-pool-exhaustion.mjs; js/admin/brain/crewAutomations.js.

Do: Do exactly the PHASES phase 5 row. Keep the service-role placeholder in repo files. Do not push or apply.

Exit when: four cron files agree on names, schedules, bodies and 120000 ms; node --check passes on crewAutomations.js; runbook exists; phase 5 Done.
Do not: apply the schedule; deploy; push.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 6 — Apply + deploy + schedule (GATED, auto-approved)

```text
Do KK brain/sale-channel-qty-sync phase 6. SOLO.

Read: PHASES phase 6; the migration; the selftest SQL; EVIDENCE.md.

Do: Do exactly the PHASES phase 6 row in this order: apply migration; run the SQL selftest with --expect-error brain_sale_channel_qty_sync_selftest_passed; RLS-audit v_sale_channel_sync_health (node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_settings --views v_sale_channel_sync_health if the flag exists, else a non-admin read returns 0 rows); record function count and the current worker version; deploy the worker; unauthenticated POST must be 401; function count unchanged; schedule `process-sale-channel-sync-queue-every-2m` and `sale-channel-sync-drift-every-15m`, unschedule `-every-10m`; read cron.job back. Raise daily_caps.sale_sync_raise via the sanctioned settings path only if the seed is missing.

Exit when: migration applied; selftest passed; 401 holds; crons read back with the right schedules; evidence updated; phase 6 Done.
Do not: supabase db push; print secrets or the cron command.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 7 — Live proof (GATED, auto-approved)

```text
Do KK brain/sale-channel-qty-sync phase 7. SOLO.

Read: PHASES phase 7; EVIDENCE.md; scripts/supabase/drain-sale-channel-sync-queue.mjs.

Do: Do exactly the PHASES phase 7 row. Call enqueue_sale_sync_drift_jobs once through brain-exec-sql, drain with preview false, and for each written variant record sellable, eBay quantity before and after, and an eBay read-back. Verify a second drain writes nothing and that no job ended partial only because Amazon is a dry run. Verify no do-not-list or backorder SKU was touched. If a write fails, retry once through the worker; if it stays failed, mark Blocked without -Chain.

Exit when: read-backs equal sellable; second drain writes nothing; health view counts recorded; phase 7 Done.
Do not: touch a do-not-list or backorder SKU; change a price or text; turn Amazon live patching on; contact a customer.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```n
## Phase 8 — Push + close (GATED, auto-approved)

```text
Do KK brain/sale-channel-qty-sync phase 8. SOLO.

Read: PHASES phase 8; EVIDENCE.md; README.

Do: Do exactly the PHASES phase 8 row. Build the file list, copy those files into a temp worktree off origin/main, commit, push HEAD:main without force, record the hash, then verify the worker on main equals the deployed source. Then set Status Done (date) and Auto-chain off on the plan README, docs/plans/README.md, docs/plans/brain/README.md and docs/plans/roadmap.md (push that docs commit too). Keep unrelated working-tree changes out.

Exit when: named files are the only pushed files; main worker matches deployed; four Status values Done; phase 8 Done with no -Chain.
Do not: push unrelated files; force push; start another plan.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/48-sale-channel-qty-sync -Phase 8 -Status Done
On hard failure mark Blocked without -Chain.
Then stop.
```n
