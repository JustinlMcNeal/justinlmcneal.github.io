# KK Brain parcel automation - runbook

Plan: [`README.md`](README.md) · [`PHASES.md`](PHASES.md). Written in phase 4 (2026-12-14). Nothing here is applied, deployed or scheduled until gated phase 5.

## What runs where

| Piece | Where | Who calls it | Writes |
|---|---|---|---|
| `parcel_inbound` | `brain-ebay-pulse` mode (no new Edge function) | Daily cron `brain-parcel-inbound-daily` (x-cron-secret) or an admin | `parcel_late` bells (one per parcel per Eastern day, dedupe `parcel-late:<import>:<date>`) with a proposed decision each; on a failed scan one `health` decision + bell per Eastern day (dedupe `parcel-inbound-fail:<date>`). Receive gap is counted only. |
| `parcel_tracking_save` | `brain-ebay-pulse` mode | Admin (phone page) or exact service key; cron refused (403) | Upsert `brain_parcel_tracking` by `parcel_import_id`. Status `label_created`, `in_transit`, `delivered`, `exception`, `unknown`. |
| `parcel_receipt_save` | `brain-ebay-pulse` mode | Admin (phone page) or exact service key; cron refused (403) | Append `brain_parcel_receipts`, one per import per Eastern day (dedupe `parcel-receipt:<import>:<date>`, first save wins). Counts by `parcel_import_items.id`, damage note, actual weight, charged grams `COALESCE(actual_charged_weight_grams, xls_charged_weight_grams)`, delta. Never changes stock. |
| Phone page | `pages/admin/parcel-receive.html` + `js/admin/parcelReceive/` | A person | Save tracking, save checklist. Receive button is disabled until a receipt exists; a person's tap (with a confirm dialog) calls the existing `receive_parcel_import_inventory` RPC. No worker ever calls it. |

Code: `supabase/functions/_shared/brainParcelInbound.ts` (DB runner), `brainParcelInboundCore.ts` (pure rules), phase 3 `brainParcelEta.ts` / `brainParcelReceive.ts`. Wiring: `supabase/functions/brain-ebay-pulse/index.ts` (`isParcelMode` dispatch before sensors).

**Bell link:** each `parcel_late` bell carries `payload.url = /pages/admin/parcel-receive.html?import=<id>`. `adminNav.js` already opens a same-site `payload.url`, so `adminNav.js` was not edited. The failed-scan health bell links to the same page.

**Never:** writes `parcel_not_received` (plan 30 owns it), receives stock, changes stock or channel quantity, places a supplier order, calls a carrier, touches eBay or Amazon.

## Rules the scan follows

- Door time: `shipped_at` + median door days per shipper when it has at least 3 delivered rows, else + 7 days.
- Late: status `label_created` or `in_transit`, import approved, not voided, not received, now past expected door time.
- Any query error: zero late bells and the run returns 500 with `errors`; one health row per Eastern day.
- `dry_run: true`: reads only, returns `would_write`, writes nothing (no bells, no decisions, no health row).
- Cron: `30 11,12 * * *` UTC; a cron call runs only when the Eastern hour is 7 (7:30 AM ET in EST and EDT), else `skipped: not_eastern_run_hour`. Admin calls run any time; `force: true` skips the hour check.

## Phase 5 steps (gated, auto-approved t182u)

1. Apply SQL (never `supabase db push`):
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270218_brain_parcel_tracking.sql`
   `node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270218b_brain_parcel_views.sql`
2. Selftest: `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-parcel-automation-selftest.sql --expect-error brain_parcel_automation_selftest_passed`; check `scripts/supabase/brain-parcel-automation-check.sql`.
3. Deploy: `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt` (add `--use-api` on 502). Function count must not change.
4. Unauthenticated `{"mode":"parcel_inbound"}` returns 401. Admin `{"mode":"parcel_inbound","dry_run":true}` writes nothing.
5. Save one tracking row on the page (or record "no number yet"); save one checklist without receiving.
6. Schedule: `node scripts/supabase/schedule-parcel-inbound-cron.mjs` (or `--dry-run` to print masked SQL). SQL mirror: `supabase/SETUP_PARCEL_INBOUND_CRON.sql` (placeholders only). Confirm crons 96, 97, 111, 113-119 unchanged.
7. Record proof in `EVIDENCE.md`.

## Rollback

- Unschedule: `SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'brain-parcel-inbound-daily';`
- Modes are additive; redeploying the previous `brain-ebay-pulse` removes them. Tables and views can stay (read-only to admins); no stock was ever written by this plan.

## Health and triage

- Health bell "Parcel inbound scan failed": read `errors` in the decision `metrics_before`; usual causes are views not applied or a renamed column. The next daily run retries.
- Late bell for a parcel that actually arrived: open the page from the bell, set status `delivered` with the arrival time. It then shows in `v_brain_parcel_receive_gap` until a person taps Receive (plan 30 bells that gap).

## Baestao (parked) and risk

Baestao stays parked: there is no Baestao API, scraper or login automation in this plan, and nothing here places, pays for or changes a supplier order. Tracking is typed in by hand from the Baestao / carrier page, so the risks are stale or mistyped data (a parcel looks late when it is not, or is never flagged because no `shipped_at` was saved), shipper names that vary (normalized to lowercase; fewer than 3 delivered rows per shipper falls back to the 7-day baseline), and Baestao warehouse delays before the carrier scan that the door-time median cannot see. Automating Baestao would mean a signed-in session or scraping, which carries account and terms risk, so it needs its own plan and Justin's go before any work starts.