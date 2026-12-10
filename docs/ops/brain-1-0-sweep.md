# Brain 1.0 orphan sweep

**Date:** 2026-12-09 (America/New_York) · **Plan:** [brain/20-brain-1-0-close](../plans/brain/20-brain-1-0-close/README.md) phase 5 · **Mode:** read-only. Nothing was deleted, disabled, or changed.

Sources: `supabase/functions/` folders, `supabase/config.toml` `[functions.*]` entries, `supabase functions list --project-ref yxdzvzscufkvewecvagq` (succeeded), `supabase secrets list` (succeeded, **names only**; values and digests not recorded), and a SELECT on `cron.job` via `brain-exec-sql.mjs` (succeeded).

## Summary

| Item | Count | Read status |
|---|---|---|
| Repo function folders (excluding `_shared`) | 101 | OK |
| Deployed functions (project `yxdzvzscufkvewecvagq`) | 98 of the 100 cap | OK |
| `config.toml` function entries | 18 | OK |
| pg_cron jobs | 17 (all active) | OK |
| Secret names | 59 | OK (names only) |

## Findings

| # | Finding | Versus cap notes | Suggested owner action (not done here) |
|---|---|---|---|
| 1 | `sync-pinterest-boards` folder is still in the repo but not deployed. | Plan 02 evidence: retired to free a slot for `brain-ebay-pulse` (Justin approved). Expected. | Optional: remove or archive the repo folder so it is not redeployed by accident. |
| 2 | `stripe-refresh-refund-details` has a folder and a `config.toml` entry but is **not deployed**. | Not named in plan 02 or 04 retirements. | Decide: deploy it if refunds need it, or drop the folder and config entry. |
| 3 | `marketplace-refresh-observations-cron` folder exists but is not deployed, and no pg_cron job references that name. | Not named in plan 02 or 04 retirements. | Decide: deploy and schedule, or remove the folder. |
| 4 | No deployed function lacks a repo folder. | Plan 04 retirements (`run-migration`, `run-migration-inventory`, `db-check`) are gone from the deployed list. Expected. | None. |
| 5 | Every `config.toml` entry has a repo folder. Most folders (83) rely on default config, with `verify_jwt` set at deploy time. | n/a | None. |
| 6 | No Amazon cron jobs are scheduled (`pause-amazon-crons.mjs` exists). Amazon cron functions are still deployed. | Amazon is plan 21, behind fiscal gates. | None for 1.0. Retirement candidates if the cap gets tight. |
| 7 | Secret list has `PINTEREST_CLIENT_SECRET` twice. One copy's name ends in a trailing space. | n/a | Optional: unset the trailing-space duplicate after confirming the code reads the clean name. |
| 8 | Headroom: 2 free function slots. | Cap is 100 (plan 02/04 notes). | Keep in the monthly runbook cap check. |

## Cron jobs (`cron.job`)

| Job name | Schedule (UTC) | Active |
|---|---|---|
| analytics-aggregate-daily | `20 8 * * *` | yes |
| autopilot-fill-daily | `0 2 * * *` | yes |
| brain-experiment-eval-daily | `0 7,8 * * *` | yes |
| brain-notifications-build-7am-et | `0 11,12 * * *` | yes |
| brain-pulse-heartbeat-8am-et | `0 12,13 * * *` | yes |
| brain-sku-score-nightly | `0 6,7 * * *` | yes |
| ebay-sync-finances-daily | `0 6 * * *` | yes |
| ebay-sync-orders-every-2h | `0 */2 * * *` | yes |
| inventory-issue-snapshots-every-30m | `*/30 * * * *` | yes |
| inventory-returns-restock-digest-daily | `0 14 * * *` | yes |
| process-sale-channel-sync-queue-every-10m | `*/10 * * * *` | yes |
| process-scheduled-social-posts | `*/5 * * * *` | yes |
| purge-old-cron-http-logs-daily | `15 3 * * *` | yes |
| refresh-social-tokens-daily | `0 3 * * *` | yes |
| sms-abandoned-cart-check | `*/10 * * * *` | yes |
| sms-coupon-reminder | `30 * * * *` | yes |
| sms-welcome-series | `45 * * * *` | yes |

## Deployed functions (98)

| Function | Status | verify_jwt |
|---|---|---|
| ai-generate | ACTIVE | true |
| ai-product-fill | ACTIVE | true |
| ai-tag-assets | ACTIVE | true |
| amazon-ai-autofill | ACTIVE | false |
| amazon-auth-callback | ACTIVE | false |
| amazon-auth-disconnect | ACTIVE | false |
| amazon-auth-import-self | ACTIVE | true |
| amazon-auth-start | ACTIVE | false |
| amazon-auth-status | ACTIVE | false |
| amazon-bulk-patch-listings | ACTIVE | false |
| amazon-bulk-requeue-draft-verification | ACTIVE | false |
| amazon-confirm-shipment | ACTIVE | false |
| amazon-delete-draft | ACTIVE | false |
| amazon-delete-listing | ACTIVE | true |
| amazon-estimate-listing-fees | ACTIVE | false |
| amazon-map-listing | ACTIVE | true |
| amazon-patch-listing | ACTIVE | true |
| amazon-preview-draft | ACTIVE | true |
| amazon-product-type-definition | ACTIVE | true |
| amazon-requeue-draft-verification | ACTIVE | false |
| amazon-sales-traffic | ACTIVE | true |
| amazon-save-draft | ACTIVE | true |
| amazon-search-product-types | ACTIVE | true |
| amazon-submit-draft | ACTIVE | true |
| amazon-submit-draft-preview | ACTIVE | true |
| amazon-sync-finances | ACTIVE | false |
| amazon-sync-listings | ACTIVE | true |
| amazon-sync-listings-cron | ACTIVE | true |
| amazon-sync-orders | ACTIVE | true |
| amazon-sync-orders-cron | ACTIVE | true |
| amazon-verify-submitted-draft | ACTIVE | false |
| amazon-verify-submitted-drafts-cron | ACTIVE | false |
| analytics-aggregate | ACTIVE | false |
| autopilot-fill | ACTIVE | false |
| auto-queue | ACTIVE | false |
| auto-repost | ACTIVE | true |
| brain-ebay-pulse | ACTIVE | false |
| brain-safe-act | ACTIVE | false |
| cart-sync | ACTIVE | false |
| coupon-upgrade | ACTIVE | true |
| create-checkout-session | ACTIVE | false |
| create-cta-label-link | ACTIVE | true |
| cta-label-redirect | ACTIVE | false |
| ebay-account-deletion | ACTIVE | false |
| ebay-ai-autofill | ACTIVE | true |
| ebay-manage-ads | ACTIVE | true |
| ebay-manage-listing | ACTIVE | false |
| ebay-migrate-listings | ACTIVE | true |
| ebay-oauth-callback | ACTIVE | false |
| ebay-refresh-token | ACTIVE | true |
| ebay-sync-finances | ACTIVE | true |
| ebay-sync-orders | ACTIVE | true |
| ebay-taxonomy | ACTIVE | true |
| ebay-webhook | ACTIVE | true |
| enqueue-sale-channel-sync | ACTIVE | true |
| facebook-post | ACTIVE | true |
| generate-social-image | ACTIVE | true |
| import-from-1688 | ACTIVE | true |
| import-product-images | ACTIVE | false |
| instagram-carousel | ACTIVE | true |
| instagram-insights | ACTIVE | true |
| instagram-oauth | ACTIVE | false |
| instagram-post | ACTIVE | false |
| inventory-returns-restock-digest | ACTIVE | true |
| lookup-orders | ACTIVE | true |
| pinterest-boards | ACTIVE | true |
| pinterest-oauth | ACTIVE | true |
| pinterest-post | ACTIVE | false |
| process-sale-channel-sync-queue | ACTIVE | true |
| process-scheduled-posts | ACTIVE | false |
| refresh-tokens | ACTIVE | true |
| relist-ebay-from-product | ACTIVE | true |
| relist-ebay-variation-group | ACTIVE | true |
| send-push-notification | ACTIVE | false |
| send-review-request | ACTIVE | false |
| send-sms | ACTIVE | false |
| share-coupon | ACTIVE | false |
| share-product | ACTIVE | false |
| shippo-create-label | ACTIVE | true |
| shippo-validate-address | ACTIVE | false |
| shippo-void-label | ACTIVE | true |
| shippo-webhook | ACTIVE | false |
| sms-abandoned-cart | ACTIVE | true |
| sms-coupon-reminder | ACTIVE | true |
| sms-redirect | ACTIVE | false |
| sms-subscribe | ACTIVE | false |
| sms-welcome-series | ACTIVE | true |
| stripe-refund | ACTIVE | true |
| stripe-webhook | ACTIVE | false |
| submit-review | ACTIVE | false |
| sync-amazon-inventory-quantity | ACTIVE | true |
| sync-ebay-inventory-quantity | ACTIVE | true |
| sync-ebay-listing-inventory-cache | ACTIVE | true |
| track-cta-label-print | ACTIVE | true |
| twilio-webhook | ACTIVE | true |
| update-order-shipping-address | ACTIVE | false |
| verify-order | ACTIVE | false |
| verify-review-token | ACTIVE | false |

## Repo folders not deployed

- `marketplace-refresh-observations-cron`
- `stripe-refresh-refund-details`
- `sync-pinterest-boards`

## `config.toml` function entries (18)

`stripe-webhook`, `stripe-refresh-refund-details`, `process-scheduled-posts`, `instagram-post`, `pinterest-post`, `share-product`, `verify-review-token`, `sms-subscribe`, `send-review-request`, `auto-queue`, `autopilot-fill`, `shippo-webhook`, `shippo-validate-address`, `update-order-shipping-address`, `cta-label-redirect`, `brain-ebay-pulse`, `brain-safe-act`, `send-push-notification`

## Secret names (59, names only)

`AMAZON_APP_ID`, `AMAZON_AUTH_REDIRECT_URI`, `AMAZON_DEFAULT_MARKETPLACE_ID`, `AMAZON_ENABLE_LIVE_DELETE`, `AMAZON_ENABLE_LIVE_PATCH`, `AMAZON_ENABLE_LIVE_SUBMIT`, `AMAZON_ENABLE_VALIDATION_PREVIEW`, `AMAZON_IAM_ROLE_ARN`, `AMAZON_LWA_CLIENT_ID`, `AMAZON_LWA_CLIENT_SECRET`, `AMAZON_OAUTH_VERSION`, `AMAZON_SP_API_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `CRON_SECRET`, `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `EBAY_DELETION_ENDPOINT`, `EBAY_DEV_ID`, `EBAY_ENABLE_LIVE_QUANTITY_PATCH`, `EBAY_ENABLE_LIVE_RELIST`, `EBAY_FULFILLMENT_POLICY_ID`, `EBAY_LOCATION_KEY`, `EBAY_PAYMENT_POLICY_ID`, `EBAY_REDIRECT_URI`, `EBAY_RETURN_POLICY_ID`, `EBAY_RUNAME`, `EBAY_VERIFICATION_TOKEN`, `EBAY_WEBHOOK_ENDPOINT_URL`, `EBAY_WEBHOOK_VERIFICATION_TOKEN`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `OPENAI_API_KEY`, `PINTEREST_CLIENT_ID`, `PINTEREST_CLIENT_SECRET`, `PINTEREST_CLIENT_SECRET` (duplicate name with trailing space), `REVIEW_TOKEN_SECRET`, `SALE_CHANNEL_SYNC_ENABLED`, `SHIPPO_API_KEY`, `SHIPPO_LIVE_API_KEY`, `SITE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_SHIPPING_EXPRESS`, `STRIPE_SHIPPING_FREE`, `STRIPE_SHIPPING_STANDARD`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TWILIO_WEBHOOK_URL`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`

No secret value or digest appears in this file.
