# KK Brain CTA — attribution contract

Written by phase 1 (2026-12-15). Read-only inventory; nothing live was changed.

## Rules

| Signal | Source | Meaning |
|---|---|---|
| Prints | `cta_label_prints` (`label_type`, `printed_at`, `order_source`) | Inserts that went in a box. Denominator. |
| Scans | `cta_label_scans` joined to `cta_label_links` by token, grouped by `label_type` and ISO week | Leading count only. Not a sale. |
| Purchases | `orders.coupon_code_used` (set by `stripe-webhook` from `kk_coupon_code`) | The only purchase signal. |
| Offer | `promotions` (`code`, `type`, `value`, `usage_count`) | `usage_count` is an aggregate; not per test. |

- `channel_cta` (eBay/Amazon labels) maps to `direct15` until a test row names another code.
- `review_cta` (KK-site labels) opens the review page; it has no coupon path in this plan.
- There is no scan-to-order foreign key. Attribution is cohort-level: scans and coupon redemptions in the same window, never a per-order join.
- `THANKS-` codes do not bump `promotions.usage_count`; exclude them from CTA purchase counts.
- Matching `coupon_code_used` to a code is case-insensitive (`workspaceLabels.js` shows `DIRECT15`, `labelPrint.js` links `promo=direct15`).
- A test window is `brain_cta_tests.window_days` (default 28). CTA levers have no `windowFor`; do not reuse plan 07's price window.
- Outcome words reuse plan 45: keep / revert / inconclusive.
