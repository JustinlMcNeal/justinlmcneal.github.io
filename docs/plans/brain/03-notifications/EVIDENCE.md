# KK Brain notifications — evidence

Phase 6 close check, 2026-12-05 (~10:50 PM ET). Docs only: nothing applied, deployed, scheduled, sent, or written to eBay in this phase.

## Phases 1-5

| # | Phase | Status | Evidence |
|---|---|---|---|
| 1 | Schema check + bell placement | Done | Findings in [`README.md`](README.md) (commit `3964ff0`) |
| 2 | Table + RLS migration | Done | `supabase/migrations/20261116_brain_notifications.sql` (commit `aee206d`) |
| 3 | Daily build function | Done | `brain-ebay-pulse` `mode:"store"` + `dry_run`; `_shared/brainPulseUtils.ts` (commit `9ecaaa3`) |
| 4 | 7:00 AM ET pg_cron | Done | `scripts/supabase/brain-notifications-cron.sql` + `schedule-brain-notifications-cron.mjs` (commits `7ef3899`, `f85a267`) |
| 5 | Admin bell UI | Done | `page_inserts/admin-nav.html` + `wireBell()` in `js/shared/adminNav.js` (commit `3f2089c`) |

## What exists live (as recorded in README by Auto, 2026-12-05)

- Migration `20261116_brain_notifications.sql` **applied** (table, RLS on, 3 policies, `authenticated` SELECT/UPDATE only, no anon/public grants).
- `brain-ebay-pulse` with `mode:"store"` **deployed** (`--no-verify-jwt`, cron-secret or admin auth).
- pg_cron job `brain-notifications-build-7am-et` **scheduled** (jobid 109, `0 11,12 * * *` with 7 AM America/New_York guard; secret not in git).
- **Live dry-run verified:** HTTP 200, `existing_check: ok`, 16 rows for `2026-12-05`, `already_stored: []`. Nothing written.

Phase 6 did not re-query live (no Supabase access in this run); the items above are taken from the README log.

## Still open (owner / Auto)

- [x] **First real cron run (verified by Auto, 2026-12-06 ~8:55 AM ET).** `cron.job_run_details` for `brain-notifications-build-7am-et`: last run 2026-12-06 12:00:00 UTC, status `succeeded`. `brain_notifications` holds 12 rows keyed `2026-12-06:*` (Pulse rows from the 2026-12-05 manual store are dated 2026-12-05). Remaining: confirm the HTTP response count against the README "How to verify one run" steps if wanted.
- [ ] **Bell check in a browser.** Open any admin page signed in as admin: badge shows today's count, Dismiss and Act remove items and stay removed after reload. Not tested in a browser yet.
- [ ] **Push.** Commits are on local main; push when ready (owner call).

## Close rule

Plan stays **Active** until both boxes above are checked. Then set phase 6 Done and Status `Done (date)` on the plan README, [`../README.md`](../README.md), [`../../README.md`](../../README.md) and [`../../roadmap.md`](../../roadmap.md).
