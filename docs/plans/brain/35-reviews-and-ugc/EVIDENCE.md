# KK Brain reviews and UGC — evidence (phase 6)

Captured 2026-12-15 (~1:00 AM ET) by Smojo, phase 6 (gated, t207u approval, Auto-run-gated on).

## Apply

| Step | Result |
|---|---|
| `20270222_v_brain_review_sentiment.sql` | APPLIED via brain-exec-sql |
| `20270222b_v_brain_review_coupons.sql` | APPLIED via brain-exec-sql |
| `20270222c_brain_review_tests.sql` | APPLIED via brain-exec-sql |
| `--audit-rls brain_review_tests --views v_brain_review_sentiment,v_brain_review_coupons` | `RLS_AUDIT_PASSED` |

Audit fix in this phase: the first audit flagged default INSERT/UPDATE/DELETE grants for `authenticated` on both views, and a non-admin authenticated user could read rows through them. Both view files now revoke ALL from `authenticated` before granting SELECT, and filter rows on `COALESCE(public.is_admin(), false) OR auth.role() = 'service_role'` (same gate as plan 30/31 views). Re-applied; non-admin reads 0 rows; anon REST 401.

## Deploy

| Function | Version | Notes |
|---|---|---|
| `brain-ebay-pulse` | 49 (was 48) | deployed `--no-verify-jwt` from a temp worktree off origin/main + plan 35 changes only |
| `send-review-request` | 68 (was 67) | delay check on the `session_id` path; **not invoked** |

- `invoke-brain-pulse.mjs --unauth-check`: PASS (401).
- Active function count: 98 before, 98 after (unchanged).

## Read-only counts (service_role claims)

| Metric | Value |
|---|---|
| `v_brain_review_sentiment` rows (product codes) | 31 |
| Reviews counted (pending + approved) | 69 |
| Ratings <= 2 | 0 |
| SKUs with sentiment `low` | 0 |
| `v_brain_review_coupons` rows | 14 |
| Coupons issued / redeemed | 14 / 0 |
| `brain_review_tests` rows | 0 |
| `sms_sends` rows | 433 (no SMS sent by this plan) |
| `review_settings.sms_request.delay_days` | 7 (not written) |

## Low-rating bell

No rating <= 2 exists, so `review_quality` was not run live. A `--mode review_quality --dry-run` against the deployed pulse returned `ok: true, low: 0, written: 0`.
