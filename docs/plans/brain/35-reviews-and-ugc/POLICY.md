# KK Brain reviews and UGC — policy

Locked in phase 1 (2026-12-15). Applies to every phase of plan 35 and to anything Brain proposes about reviews.

## Rules

| Rule | Detail |
|---|---|
| Coupons only for KK site reviews | A review coupon is only for a review already stored in `reviews` on karrykraze.com. Brain never creates a review, and never asks for one in exchange for a coupon outside the existing flow. |
| No reward for marketplace reviews | No coupon, refund, discount, or gift for eBay or Amazon reviews or feedback. Both marketplaces ban incentivized reviews. |
| No percent raise | The review coupon stays at the `review_settings` `coupon` value (seed 5%, prefix `THANKS`). Brain only measures redemption. It does not propose a higher percent. |
| No listing end | A low rating raises a propose-only `quality` bell (stop restock, find a better supplier). Brain never ends a listing, writes stock, or calls `ebay-manage-listing` from this plan. Ending a listing stays human. |
| No SMS or email from this plan | This plan never invokes `send-review-request` and never sends SMS or email. Customer sends need Justin's go. |
| No PII in brain views | Brain review views expose code, rating, status, counts and dates only. No email, phone, or reviewer name. |

## UGC photos

Review `photo_url` values are a list handed to plan 22 (social creative pod). Brain does not repost or publish them.
