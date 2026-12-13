# Plan 29 evidence

## Phase 13 - apply, deploy, push (2026-12-13, Justin go "go 29 phase 13")

| Check | Result |
|---|---|
| Migration `20270216_v_brain_image_gaps.sql` | Applied via `brain-exec-sql.mjs --file` (no `db push`). |
| Migration `20270216b_brain_image_staging.sql` | Applied via `brain-exec-sql.mjs --file`. Creates `brain_image_originals` (append-only trigger), `brain_image_jobs`, private staging bucket policy. |
| RLS audit `brain_image_originals` | RLS_AUDIT_PASSED (re-run; the first run right after the apply reported 1 failure, a later full re-run passed with RLS on, admin-only SELECT policy, anon/PUBLIC denied, REST anon probe 401). |
| RLS audit `brain_image_jobs` | RLS_AUDIT_PASSED (same note). |
| Extra view audit (not required by the block) | `v_brain_image_gaps` has `security_invoker=true`, but a non-admin authenticated read returned 76 rows (expected 0 for admin-only). It exposes product gap flags only; open item for the plan close. |
| Deploy `brain-safe-act` | Deployed to yxdzvzscufkvewecvagq with `--no-verify-jwt`. |
| Deploy `brain-ebay-pulse` | Deployed to yxdzvzscufkvewecvagq with `--no-verify-jwt`. |
| Unauthenticated POST `brain-safe-act` | HTTP 401. |
| Unauthenticated POST `brain-ebay-pulse` | HTTP 401. |
| Function count | Unchanged: `[functions.*]` blocks 18, function folders 102 (phase 1 said 101 excluding `_shared`). No new function. |
| `ebay_image_set` flag | Not present in `brain_settings.act_type_enabled` (fails closed = off). Not turned on. |
| Selftests before push | p5 48, p6 19, p7 25, p8 27, p11 38, p12 46: all passed, 0 failed. |
| eBay / generator / update_item | None called. |
