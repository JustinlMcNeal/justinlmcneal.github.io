# KK Brain notifications — evidence

Phase 6 close, 2026-12-06 (~10:00 AM ET). Docs only in this close: nothing applied, deployed, scheduled, sent, pushed, or written to eBay.

## Phases 1-5

| # | Phase | Status | Evidence |
|---|---|---|---|
| 1 | Schema check + bell placement | Done | Findings in [`README.md`](README.md) (commit `3964ff0`) |
| 2 | Table + RLS migration | Done | `supabase/migrations/20261116_brain_notifications.sql` (commit `aee206d`) |
| 3 | Daily build function | Done | `brain-ebay-pulse` `mode:"store"` + `dry_run`; `_shared/brainPulseUtils.ts` (commit `9ecaaa3`) |
| 4 | 7:00 AM ET pg_cron | Done | `scripts/supabase/brain-notifications-cron.sql` + `schedule-brain-notifications-cron.mjs` (commits `7ef3899`, `f85a267`) |
| 5 | Admin bell UI | Done | `page_inserts/admin-nav.html` + `wireBell()` in `js/shared/adminNav.js` (commit `3f2089c`) |

## What exists live

- Migration `20261116_brain_notifications.sql` **applied** (table, RLS on, 3 policies, `authenticated` SELECT/UPDATE only, no anon/public grants).
- `brain-ebay-pulse` with `mode:"store"` **deployed** (`--no-verify-jwt`, cron-secret or admin auth).
- pg_cron job `brain-notifications-build-7am-et` **scheduled** (jobid 109, `0 11,12 * * *` with 7 AM America/New_York guard; secret not in git).
- **Live dry-run (2026-12-05, ~10:50 PM ET):** HTTP 200, `existing_check: ok`, 16 rows for `2026-12-05`, `already_stored: []`. Nothing written.
- **First real cron run verified 2026-12-06** (see below).
- **Signed-in bell check confirmed by Justin 2026-12-06** (see below).

## First real 7:00 AM ET cron run (2026-12-06)

Read-only check of live project `yxdzvzscufkvewecvagq` (America/New_York). Job is active as jobid 109, schedule `0 11,12 * * *`, command shape still calls `brain-ebay-pulse` with `mode:"store"`.

`cron.job_run_details` for job 109:

- 6:00:00 AM ET (11:00:00.266–11:00:00.331 UTC): status `succeeded`, return `0 rows` — EST hour-guard no-op (~65 ms).
- 7:00:00 AM ET (12:00:00.299–12:00:00.376 UTC): status `succeeded`, return `1 row` — the `net.http_post` was issued (~76 ms).

`net._http_response` id 72268: HTTP 200, not timed out. Body: `{"ok":true,"mode":"store","dry_run":false,"created_for_date":"2026-12-06","row_count":12,"written":12,"skipped_existing":0}`. This was the only store-mode pg_net response since 2026-12-05.

`brain_notifications`: 12 rows for `2026-12-06`, all created together at 7:00:09 AM ET (12:00:09.412 UTC). All 12 were still open (no dismiss/act) at the morning check. 12 earlier rows dated `2026-12-05` remain from a manual store at 11:13:48 PM ET on 2026-12-05; the bell queries today's Eastern date only, so those should not show on 2026-12-06.

Today's 12 rows:

- action / `stock_sync` (eBay qty above sellable): KK-0002 (Mini Tote; two variants 0 vs 1), KK-0006 (Celestial Round Bag; 0 vs 1), KK-0010 (Vintage Celtic Chain Bracelet; 0 vs 1), KK-0059 (Yogurt Cup Charm Keychain; 3 vs 4). These four match the expected stock-over-live set. Earlier false positives (KK-0012, KK-0035, KK-0059B, KK-0016B, KK-0017B as stock-over) did not recur.
- warn / `revive` (no 30d sales): KK-0001, KK-0022, KK-0032, KK-0039, KK-0059B, plus info `revive-more` (23 candidates, first 5 shown — the planned cap exception).
- warn: `multi-buy-low` (0/7 orders), `soft-profit-batch` (3 orders under ~$2 net in 14d).

## Bell check (owner)

Justin confirmed 2026-12-06 at 10:00 AM ET, signed in as admin in Microsoft Edge: the badge showed today's items, Dismiss and Act worked, and the clicks persisted on reload. His words: "Everything worked and seems good."

## Push

Owner authorized the docs-only commit and push 2026-12-06 (~10:08 AM ET). This close does not apply migrations, deploy functions, or write to eBay.

## Close rule

Both close boxes (first real cron run + signed-in bell check) are done. Phase 6 is Done (2026-12-06). Status is `Done (2026-12-06)` on this plan README, [`../README.md`](../README.md), [`../../README.md`](../../README.md) and [`../../roadmap.md`](../../roadmap.md).
