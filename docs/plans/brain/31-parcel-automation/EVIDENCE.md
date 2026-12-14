# KK Brain parcel automation — evidence

Phase 5 (gated, auto-approved t182u), run 2026-12-14 ~12:30 AM ET by Smojo on DESKTOP-OBNQ0IS.

| Step | Result |
|---|---|
| Apply `20270218_brain_parcel_tracking.sql` | APPLIED via `brain-exec-sql.mjs` (exit 0) |
| Apply `20270218b_brain_parcel_views.sql` | APPLIED (exit 0) |
| SQL selftest `--expect-error brain_parcel_automation_selftest_passed` | PASS, rolled back with expected message |
| Check `brain-parcel-automation-check.sql --split` | Tables RLS on, anon none, authenticated no write; 4 views anon none; imports approved 6, unreceived 2; cron rows 0 before scheduling |
| RLS audit tables | `RLS_AUDIT_PASSED` (admin SELECT + service ALL policies, non-admin 0 rows, anon REST 401) |
| RLS audit views | anon REST probes on views 401 (the audit script errored after its probes, at brain-exec-sql.mjs:303; grant check above already shows views anon-denied) |
| Deploy `brain-ebay-pulse --no-verify-jwt` | Deployed (no `--use-api` needed) |
| Function count | 98 ACTIVE before, 98 after (unchanged) |
| Unauthenticated `{"mode":"parcel_inbound"}` | HTTP 401 `unauthorized` |
| Dry run `parcel_inbound` (cron secret, `dry_run`, `force`) | 200 ok; late candidates 0, would_write 0; receive gap 0; errors []; written 0. `brain_decisions` 235 before and after |
| Save modes via cron | `parcel_tracking_save` and `parcel_receipt_save` both 403 `admin_required`, written 0 |
| Tracking row | No number yet (no in-transit parcel has a tracking number). Table has 0 rows |
| Checklist row | Not saved live: the save modes need a signed-in admin on the phone page (the local service key was refused 401 by the admin gate, and both open imports are real unreceived parcels, so no fake count was written). Insert and RLS were proven in the rolled-back SQL selftest. First real save happens on the page at the next parcel arrival |
| Cron | `brain-parcel-inbound-daily` jobid 120, `30 11,12 * * *`, active, x-cron-secret (masked). Diff of cron.job before/after: only job 120 added; 96, 97, 111, 113-119 unchanged (same command hashes) |
| Stock | No receive: approved 6, unreceived 2, last `inventory_received_at` 2026-11-11 unchanged. No stock, channel qty or supplier order touched |


## Phase 6 — push + close (2026-12-14)

- Scoped push from a temp worktree off origin/main, no force: commit e1396a2 (27 plan 31 files; indexes changed only on the plan 31 row). Other plans' uncommitted edits, products.html and listingDraft.js not pushed.
- Offline checks in the worktree before push: 31-parcel-automation-selftest 59/0, p4-selftest 40/0, node --check clean, no secrets.
- README and the three indexes Status Done (2026-12-14); Auto-chain off. No stock received, no orders, no marketplace writes.
