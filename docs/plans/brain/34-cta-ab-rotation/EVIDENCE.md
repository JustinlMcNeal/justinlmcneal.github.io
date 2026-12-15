# CTA A/B rotation — EVIDENCE (phase 5)

**Date:** 2026-12-15 (ET). Gated phase 5, covered by t207u + Auto-run-gated on. Internal infra only.

## Applied

- `20270221_v_brain_cta_weekly.sql`, `20270221b_v_brain_cta_purchases.sql`, `20270221c_brain_cta_tests.sql` applied via `brain-exec-sql.mjs --file` (exit 0 each).
- RLS audit (`--audit-rls brain_cta_tests --views v_brain_cta_weekly,v_brain_cta_purchases`): `RLS_AUDIT_PASSED`.

## Deployed

- `brain-ebay-pulse` deployed (project yxdzvzscufkvewecvagq, --no-verify-jwt). `invoke-brain-pulse.mjs --unauth-check` → 401 PASS.
- Note: local `supabase/config.toml` has an uncommitted `[inbucket]`→`[local_smtp]` rename that CLI 2.72.4 rejects. Deploy used a temporary in-place revert, restored right after (backup `backups/config.toml.p34-5.bak`). Not this plan's edit.

## Read-only 30-day counts

| Source | Result |
|---|---|
| `v_brain_cta_weekly` (week_start ≥ today−30) | 0 rows (no prints/scans in window) |
| `v_brain_cta_purchases` (week_start ≥ today−30) | 0 rows (no coupon orders in window) |

Zero is a valid baseline.

## Unchanged

- `promotions`: 2844 rows, `direct15` row present (1), table md5 identical before and after propose (`61e4825669feb202cdcb36f25b1e5e71`).
- `js/admin/lineItemsOrders/labelPrint.js`: still references `direct15` (2 matches); no git diff. `imgs/packing-label.png`: no git diff.

## Proposed test (one call)

- `node scripts/brain/34-cta-ab-rotation-p5-invoke.mjs propose` → HTTP 200, `propose_only: true`, written 2.
- `brain_cta_tests`: 1 row, `cta-offer-2026-12-15-eb3cf7d0-test`, status `proposed`, is_test true, lever offer, control direct15 vs free-shipping (proposal only), 28 days.
- `brain_decisions`: 1 row `a32ad342-b6a5-4e5f-970d-4b96d3c3f05a` (lever cta_offer).
- No active test, no new live coupon, no insert, banner or print change.
