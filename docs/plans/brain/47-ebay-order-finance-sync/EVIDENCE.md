# KK Brain eBay order and finance sync — evidence

No secrets, tokens, cron commands or buyer data recorded here.

## Phase 6 — Apply + deploy + schedule (2026-12-13, ~8:40 PM ET)

**Migration**
- `supabase/migrations/20270232_ebay_order_finance_sync.sql` applied via `node scripts/supabase/brain-exec-sql.mjs --file …` (APPLIED, rows=0). No `supabase db push`.
- SQL selftest: PASS, rolled back with `brain_ebay_order_finance_sync_selftest_passed`.

**RLS audit** (`--audit-rls ebay_sync_runs,ebay_sync_locks --views v_ebay_order_profit`)
- First run failed 2 checks: `v_ebay_order_profit` still granted INSERT/UPDATE/DELETE to `authenticated`, and the REST anon probe hit PGRST205 (schema cache not reloaded).
- Fix appended to the migration and applied: `REVOKE ALL` on the view from PUBLIC/anon/authenticated, `GRANT SELECT` to authenticated, `GRANT ALL` to service_role, `NOTIFY pgrst, 'reload schema'`.
- Re-run: all OK (exit 0). Both tables RLS on with admin SELECT + service ALL; anon/PUBLIC denied; authenticated SELECT only; view `security_invoker=true`; non-admin SELECT returns 0 rows; REST anon probe 401 on all three.

**Deploy** (each kept its current `verify_jwt: true`; no `--use-api` needed)

| Function | Before | After |
|---|---|---|
| `ebay-sync-orders` | v68 | v69 ACTIVE |
| `ebay-sync-finances` | v58 | v59 ACTIVE |
| `ebay-webhook` | v58 | v59 ACTIVE |

- Function count: 98 ACTIVE before and after (unchanged).
- Unauthenticated POST to `ebay-sync-finances`: HTTP 401.

**Crons** (read back from `cron.job`; command md5 used to confirm unchanged)

| Job | Name | Schedule | Timeout 120000 | Body | Change |
|---|---|---|---|---|---|
| 96 | ebay-sync-orders-every-2h | `0 */2 * * *` | yes | `{"days_back":3}` | timeout added (job id kept, `cron.alter_job`) |
| 97 | ebay-sync-finances-daily | `20 6 * * *` | yes | `{"days_back":90,"trigger":"catchup"}` | moved from `0 6 * * *`, 90-day catch-up, timeout added |
| 116 | ebay-sync-orders-poll-every-5m | `2-57/5 * * * *` | yes | `{"mode":"poll","trigger":"poll"}` | new (`schedule-ebay-order-poll-cron.mjs`), sends cron secret |
| 113 | process-sale-channel-sync-queue-every-2m | `*/2 * * * *` | — | — | unchanged (md5 match) |
| 114 | sale-channel-sync-drift-every-15m | `*/15 * * * *` | — | — | unchanged (md5 match) |
| 115 | listing-create-after-receive-every-10m | `*/10 * * * *` | — | — | unchanged (md5 match) |


## Phase 7 — Live proof (2026-12-13, ~8:45 PM ET)

**Auth fix found and applied (blocker for the 2-hour import)**
- A service-role full sync returned 401 `unauthorized`, and so did cron 96's own call: the service JWT stored in the cron jobs and local env no longer equals the function's env service key (strict constant-time check from plan 09). The last `ebay_api_` order import was 2026-12-10 20:00 UTC, so the 2-hour import had been failing since then. The poll (cron secret) was unaffected.
- Fix: `ebay-sync-orders` accepts the cron secret for full runs too (not only poll); `ebay-sync-finances` accepts the cron secret (cron 97). Deployed both (verify_jwt kept true). Crons 96 and 97 got the `x-cron-secret` header via `cron.alter_job` in-DB (secret copied from job 116, never printed). Schedules, bodies and timeouts unchanged; 113, 114, 115 untouched.
- Unauthenticated POST still 401 on `ebay-sync-orders` and `ebay-sync-finances`.

**Poll runs** (`ebay_sync_runs`, cron 116)

| Started (UTC) | ok | Seconds | Fetched | Changed | Follow-on finance |
|---|---|---|---|---|---|
| 2026-12-14 01:37:02 | yes | 1.0 | 0 | 0 | no (poll_no_changes) |
| 2026-12-14 01:42:01 | yes | 0.6 | 0 | 0 | no (poll_no_changes) |

No order changed, so no sale-sync job was queued (no duplicate possible).

**Full order sync + finance after orders** (cron 96 command run once by hand, service bearer + cron secret, `days_back` 3)
- Orders run: started 01:43:15, finished 01:43:27 (11.8 s), ok; fetched 5, synced 0 new, updated 12, tracking updated 11, older open picked/fetched 7/7, variants repaired 1, unmatched 0.
- Finances run, trigger `after_orders`: started 01:43:28 (after the orders run finished), finished 01:43:29, ok; `days_back` 30; 24 transactions, 22 rows upserted, 2 label rows, 0 label costs changed, 0 unlinked sessions, fee months updated 2, 0 failures.

**Check SQL** (`brain-ebay-order-finance-sync-check.sql`)
- Objects and grants OK (bad grants 0). Unmatched finance sessions: 0 (phase 1 had 4; relink fixed). Shipped with label cost unknown: 1 (oldest 2026-10-28; Shippo 0). Shipped without tracking: 0 (phase 1 had 7). Polls last hour 2, avg 0.8 s. Failed runs 24h: 0; stale: no. Health keys: none. Locks held: none.
- Finance status: complete 60, estimated_no_ad_fee 14, partial 1, pending_finances 6, refunded 7.
- No new eBay order arrived during the run, so no sale-to-import minutes recorded.

## Phase 8 — Push + close (2026-12-13)

Scoped push from a temp worktree off origin/main, no force. Pushed files (nothing else):

- `supabase/migrations/20270232_ebay_order_finance_sync.sql`
- `scripts/supabase/brain-ebay-order-finance-sync-selftest.sql`
- `scripts/supabase/brain-ebay-order-finance-sync-check.sql`
- `scripts/supabase/brain-ebay-order-finance-sync-rollback.sql`
- `supabase/functions/_shared/ebaySyncCore.ts`
- `supabase/functions/_shared/ebayOrderCancelAware.ts`
- `supabase/functions/ebay-sync-orders/index.ts`
- `supabase/functions/ebay-sync-finances/index.ts`
- `supabase/functions/ebay-webhook/index.ts`
- `scripts/brain/47-ebay-order-finance-sync-selftest.mjs`
- `supabase/SETUP_EBAY_SYNC_CRON.sql`
- `supabase/SETUP_EBAY_FINANCES_CRON.sql`
- `supabase/SETUP_EBAY_ORDER_POLL_CRON.sql`
- `scripts/supabase/schedule-ebay-order-poll-cron.mjs`
- `scripts/supabase/restore-pg-cron-jobs.mjs`
- `pages/admin/settings.html`
- `js/admin/lineItemsOrders/ebayOrderSync.js`
- `js/admin/brain/crewAutomations.js`
- `docs/ops/ebay-order-finance-sync.md`
- `docs/plans/brain/47-ebay-order-finance-sync/README.md`
- `docs/plans/brain/47-ebay-order-finance-sync/PHASES.md`
- `docs/plans/brain/47-ebay-order-finance-sync/PROMPTS.md`
- `docs/plans/brain/47-ebay-order-finance-sync/EVIDENCE.md`
- `docs/plans/README.md` (plan 47 row only)
- `docs/plans/roadmap.md` (plan 47 row only)
- `docs/plans/brain/README.md` (plan 47 row only)

- `js/admin/brain/crewAutomations.js` on main was UTF-16 LE; pushed as UTF-8 (same content plus the two plan 47 rows).
- README.md was accidentally deleted locally during this phase (untracked, unrecoverable) and was reconstructed; the phase 1 findings section is lost.
- Status Done (2026-12-13) and Auto-chain off on README and the three indexes.
- Commit `8df844d` pushed to main (f78da62..8df844d), no force. Deployed sources for ebay-sync-orders, ebay-sync-finances, ebay-webhook, ebaySyncCore.ts and ebayOrderCancelAware.ts match main.
- Node selftest: two source-text checks still expected the pre-phase-7 auth (cron secret poll-only, finance admin-only); updated to the phase 7 behavior; 99/99 pass. `node --check` passes on both JS files.
