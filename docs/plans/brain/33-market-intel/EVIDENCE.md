# KK Brain market intel — evidence

**Plan:** [`README.md`](README.md) · phases [`PHASES.md`](PHASES.md)

## Phase 5 — apply, deploy, live paste proof (2026-12-14, auto-approved t183u)

| Step | Result |
|---|---|
| Apply `20270240_brain_market_intel.sql` | APPLIED via brain-exec-sql (rows=0) |
| Apply `20270240b_brain_market_intel_views.sql` | APPLIED (rows=0) |
| SQL selftest `--expect-error brain_market_intel_selftest_passed` | PASS (rolled back) |
| SELECT check (3 statements) | Both tables and RLS present; bad_grants 0; 4 policies; 0 rows |
| Offline selftest `scripts/brain/33-market-intel-selftest.mjs` | 42 passed, 0 failed |
| RLS audit (2 tables + 4 views) | First run FAILED: the 4 views kept default authenticated INSERT/UPDATE/DELETE grants. Fix: views file now does `REVOKE ALL ... FROM PUBLIC, anon, authenticated` before `GRANT SELECT`. Re-applied; `RLS_AUDIT_PASSED` (security_invoker on all views, non-admin 0 rows, anon REST 401) |
| Deploy `brain-ebay-pulse` (`--no-verify-jwt`) | Deployed (no 502, `--use-api` not needed) |
| Unauthenticated POST | 401 |
| Live paste proof `scripts/brain/33-market-intel-live.mjs` | `LIVE_PROOF_PASSED` (admin JWT minted, signed out in finally) |

### Live paste proof detail

| Check | Value |
|---|---|
| comps_ingest dry_run (own_sales, is_test) | 200, row_count 1, written 0 |
| comps_ingest | 200, import `d96abf91-278b-4bc7-ae47-55dfadeb8d06`, row_count 1, written 2, proposals 0 (test batch) |
| Tables | 1 test import, 1 comp row, 0 decisions for the test SKU |
| Views | Test row absent from `v_brain_market_comps_live` (by design); comps_live 0, price_position 0, title_gaps 0, own_demand 10 |
| comps_void | 200, imports_voided 1, comps_voided 1; after void: import voided, 0 unvoided comps (nothing deleted) |

No eBay HTTP, no scraping, no marketplace writes, no price or listing change.

Note: the local service-role key is refused by the function's exact-key gate (same as plans 31/47), so the proof used a minted admin session.

