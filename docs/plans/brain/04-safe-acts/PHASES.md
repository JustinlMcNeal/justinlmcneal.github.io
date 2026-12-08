# KK Brain safe acts — phases

**One phase per job.** Auto-chained by `scripts/kk-crew-dispatch/next.ps1` (plan README: `Auto-chain: on`, `Gated phases: 6, 7`). Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / findings |
| `D` | Database files |
| `F` | Edge function code |
| `U` | Admin UI |
| `solo` | Shared files, live steps, close |

All phases here share files with their neighbours, so there are no parallel waves: run them in order.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + qty path findings | Done (2026-12-05) | — | solo | Mark indexes Active. Read `sync-ebay-inventory-quantity`, `_shared/inventoryEbaySyncUtils.ts`, `_shared/virtualBundleChannelQty.ts`, `_shared/ebayDoNotList.ts`. Record in README: how `preview` and run logging work, what audit already exists, how virtual bundles and variation listings behave, and exactly which listings are eligible for a lower-only act | Findings in README; eligibility rules written; indexes Active | Change any code; call eBay |
| 2 | Act-log table migration (file only) | Done (2026-12-05) | 1 | D | Write one migration creating `public.brain_act_log`: id, notification_id, act_type, product_id, variant_id, sku, before_qty, after_qty, sync_run_id, status (`previewed`/`applied`/`failed`/`undone`), undo_of, error, created_at, created_by. RLS on, admin read, service role write, no anon. `create table if not exists` | Migration file reviewed against the notifications migration's RLS style | Apply it; touch other tables |
| 3 | Safe-act function: preview + confirm | Done (2026-12-05) | 2 | F | Add `supabase/functions/brain-safe-act/index.ts` (admin auth only, no cron): `mode:"preview"` recomputes live admin stock for a `stock_sync` notification and returns before/after; `mode:"confirm"` re-checks, enforces lower-only, do-not-list, virtual-bundle and variation rules from phase 1, the 10/day cap (from `brain_act_log`), then calls the existing qty sync path and logs a row | Code written; local type check passes; every refusal path returns a reason | Deploy; call eBay; raise qty; touch ads or prices |
| 4 | Undo mode | Done (2026-12-05) | 3 | F | Add `mode:"undo"` to the same function: restores `before_qty` only if the log row is `applied`, is under 7 days old, current eBay qty still equals `after_qty`, and today's cap has room; logs a new row with `undo_of` | Code written; type check passes; refusals have reasons | Deploy; call eBay |
| 5 | Bell Confirm + Undo UI | Done (2026-12-05) | 4 | U | In the admin bell, `stock_sync` items get a Confirm button (preview before/after first, then confirm). Add a small "Recent acts" list with Undo. Handle every refusal with a plain message. Keep Dismiss and the existing Act link | Code written; syntax check passes; lineItemsOrders page unaffected | Commit or push; call eBay; touch non-stock items |
| 6 | Apply + deploy + unlock (GATED: owner go) | Done (2026-12-05) | 5 | solo | Auto applies the migration, deploys `brain-safe-act`, flips `SAFE-ACTS.md` to Unlocked (qty-lower only, date, owner note), ships the UI by commit + push of only the bell files | Table live with RLS; function deployed and returns 401 unauthenticated; SAFE-ACTS updated | Run a live act |
| 7 | Live smoke on one real listing (GATED: owner picks it) | Done (2026-12-07) | 6,9 | solo | With Justin's chosen OOS listing: preview, confirm, verify eBay qty via API, then undo and verify; record in `EVIDENCE.md` | Both directions verified and logged | Touch any other listing |
| 9 | Fix stock + ads sensors (sellable qty, not raw stock) | Done (2026-12-05) | 1 | solo | Rewrite `sensorStockSync` and `sensorAds` in `brainPulseSensors.ts` to read `v_inventory_channel_sync_candidates` (active listing, known eBay qty, `available_qty_nonneg` < eBay qty; do-not-list excluded; fail closed). Emit `stock-oos-live-<code>` / `stock-over-live-<code>`; raise cases become one info item. Verified against live by read-only SQL: finds KK-0002/0006/0010/0059, not the five 2026-12-05 false positives | Code written; type check passes; SQL check matches; phase 9 Done | Deploy; call eBay; write to tables |
| 8 | Close | Done (2026-12-07) | 7,9 | solo | Status Done (date) on plan README + all indexes + roadmap only if phase 7 passed; otherwise Active with open steps | Indexes match reality | Mark Done unverified |
