# KK Brain sale channel qty sync - evidence

## Phase 6 - apply + deploy + schedule (2026-12-13, ~4:55 PM ET)

Owner approval t176u (auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS.

| Check | Result |
|---|---|
| Migration 20270233_sale_channel_qty_sync.sql | Applied via brain-exec-sql.mjs (re-applied after the RLS fix below; re-apply safe) |
| SQL selftest | PASS, rolled back with brain_sale_channel_qty_sync_selftest_passed |
| RLS audit (--audit-rls brain_settings,inventory_sale_sync_queue --views v_sale_channel_sync_health) | RLS_AUDIT_PASSED; non-admin reads 0 rows on all three; anon REST probe 401 on all three |
| daily_caps.sale_sync_raise | 50 (seeded; no raise needed) |
| Function count before / after | 98 / 98 |
| Worker version before / after | v20 (2026-12-09 23:53 UTC) / v21 (2026-12-13 21:52 UTC), deployed --no-verify-jwt (unchanged) |
| Unauthenticated POST | 401 |
| Cron process-sale-channel-sync-queue-every-2m | jobid 113, */2 * * * *, active, timeout_milliseconds 120000 |
| Cron sale-channel-sync-drift-every-15m | jobid 114, */15 * * * *, active (calls the SQL function directly, no HTTP timeout) |
| Old process-sale-channel-sync-queue-every-10m | Unscheduled (absent from cron.job) |

**RLS fix during phase 6:** the first audit failed (view lacked security_invoker=true, repo rule). The migration now sets the view to security_invoker = true, security_barrier = true, adds policy inventory_sale_sync_queue_admin_select (SELECT, is_admin()), revokes the stale anon/PUBLIC grants and authenticated write grants on inventory_sale_sync_queue (RLS already denied them). Rollback drops the new policy.

## Phase 7 - live proof (2026-12-13, ~4:55 PM ET)

Owner approval t176u (auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. No customer contact, no price or listing text change, Amazon live patch untouched.

| Check | Result |
|---|---|
| Drift before (v_inventory_channel_sync_candidates, eBay qty <> sellable) | 5 rows: 1 active (KK-0002 variant f9416618, eBay 3 vs sellable 5) + 4 ended listings (KK_0065, KK-0011, KK-0058, KK-1047), skipped by design (ended, never relisted here) |
| enqueue_sale_sync_drift_jobs(50), run 1 | lowers 0, raises 1, deferred 0; raise cap 50, raises_today 0, acts_enabled true; key drift:f9416618-...:2026-12-13:16 |
| Drain 1 (drain-sale-channel-sync-queue.mjs --live, preview false) | claimed 1, succeeded 1, direction raise, queued 5, pushed 5, path ebay_variation_child_update_qty |
| Written variant | KK-0002-f9416618 (eBay item 377131571269, offer 154739964011): sellable 5, eBay before 3, after 5 |
| eBay read-back | refresh-ebay-product-cache.mjs KK-0002 (cache synced 21:55:10 UTC): eBay qty 5 = sellable 5 |
| Do-not-list / backorder | 0 of 1 touched jobs on an ebay_do_not_list or site_only_backorder product |
| enqueue run 2 + drain 2 | raise_drift 0, enqueued 0; worker claimed 0, processed 0 (no write) |
| Partial for Amazon dry run | 0 jobs partial in the last hour |
| v_sale_channel_sync_health (service role) | pending 0, processing 0, stale 0, stuck 0, failed 0, dead_total 1 (2026-08 legacy), dead_today 0, succeeded_today 1, partial_today 0, raises_today 1, lowers_today 0, drift_enqueued_today 1, raise_cap 50, acts_enabled true |


## Phase 8 - push + close (2026-12-13, ~5:05 PM ET)

Owner approval t176u (auto-run-gated on). Run by Smojo from DESKTOP-OBNQ0IS. Scoped push from a temp worktree off origin/main (a16e08f), no force.

| Check | Result |
|---|---|
| Code commit on main | 87857eb (a16e08f..87857eb), 22 files, nothing else |
| Worker on main vs deployed v21 | 7/7 worker files (process-sale-channel-sync-queue/index.ts, saleChannelSyncCore/Types/Orchestrator/EbayTarget/AmazonTarget.ts, saleSyncQueue.ts) hash-equal to the deployed working tree; all last edited before the 21:52 UTC deploy |
| JS selftest in worktree | node scripts/brain/48-sale-channel-qty-sync-selftest.mjs exit 0 |
| Docs commit | Plan 48 README/PHASES/EVIDENCE plus only the plan 48 row in docs/plans/README.md, docs/plans/brain/README.md, docs/plans/roadmap.md (other plans' local edits kept out) |

**Pushed files (code commit):** supabase/migrations/20270233_sale_channel_qty_sync.sql; scripts/supabase/brain-sale-channel-qty-sync-{check,rollback,selftest}.sql; scripts/brain/48-sale-channel-qty-sync-selftest.mjs; supabase/functions/_shared/saleChannelSync{Core,Types,Orchestrator,EbayTarget,AmazonTarget}.ts; supabase/functions/_shared/saleSyncQueue.ts; supabase/functions/process-sale-channel-sync-queue/index.ts; supabase/SETUP_SALE_CHANNEL_SYNC_CRON.sql; scripts/supabase/{schedule-sale-channel-sync-cron,restore-pg-cron-jobs,recover-after-pool-exhaustion}.mjs; js/admin/brain/crewAutomations.js; docs/ops/sale-channel-qty-sync.md; docs/plans/brain/48-sale-channel-qty-sync/{README,PHASES,PROMPTS,EVIDENCE}.md.

**Pushed files (docs commit):** docs/plans/brain/48-sale-channel-qty-sync/{README,PHASES,EVIDENCE}.md; docs/plans/README.md; docs/plans/brain/README.md; docs/plans/roadmap.md.
