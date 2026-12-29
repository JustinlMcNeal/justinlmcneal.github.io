# Web 02 — eBay feedback as site reviews

**Status:** PARKED (not scheduled; resume only when Justin asks)
**Auto-chain:** off
**Gated phases:** 1, 3

**Goal:** Import buyer feedback received by karrykrazee, show it on the matching product page labeled **eBay review**, and show it on the matching line in admin Orders.

[PHASES.md](PHASES.md)

## Data flow

1. A proposed daily Edge function `ebay-sync-feedback` reads [Commerce Feedback getFeedback](https://developer.ebay.com/api-docs/master/commerce/feedback/openapi/3/commerce_feedback_v1_beta_oas3.json): `GET /commerce/feedback/v1/feedback`, `user_id=karrykrazee`, `feedback_type=FEEDBACK_RECEIVED`. A seller user token returns `orderLineItemSummary.listingId` and `orderLineItemId`. Scopes listed: `https://api.ebay.com/oauth/api_scope/commerce.feedback.readonly` (preferred) and `…/commerce.feedback`.
2. Match the line to `line_items_raw.stripe_line_item_id` (`ebay_li_<lineItemId>`, see `ebay-sync-orders`), and the listing to `ebay_listing_inventory_cache.ebay_item_id` / `ebay_sku`.
3. Upsert by `feedbackId` into `public.reviews` with `source='ebay'`; used by `js/product/reviewSection.js` and admin Orders.

Alternative: [Trading GetFeedback](https://www.developer.ebay.com/Devzone/XML/docs/Reference/eBay/GetFeedback.html) returns item, transaction and order line IDs but is decommissioned **June 30, 2027**. [eBay authorization](https://www.developer.ebay.com/develop/guides/authorization.md) says Trading needs an OAuth user token; traditional APIs use no scopes.

**Current access:** `supabase/functions/_shared/ebayUtils.ts` and `ebay-refresh-token` refresh the `marketplace_tokens` eBay user token without feedback scopes. Expect re-consent; live grants unchecked.

**Automatic text:** eBay adds automated feedback only to some eligible orders; `automatedFeedback=true` marks it ([eBay Seller Center](https://www.ebay.com/sellercenter/news/2025-august/seller-protection)). The wording "Order completed successfully—tracked and on time." is from a [third party](https://www.3dsellers.com/blog/ebay-automatic-feedback); verify on real data.

**Privacy:** Never store, log or display buyer usernames, emails, avatars, profile info or photos. Public label: **eBay review**.

## Open questions

- **eBay terms:** The full [API License Agreement](https://developer.ebay.com/join/api-license-agreement) could not be opened. It requires deleting eBay Content that is no longer public; a [community quote](https://community.ebay.com/forum/talk-to-your-fellow-developers-57970/topic/questions-about-the-api-license-agreement-163859/) says don't mix eBay and non-eBay content in public displays. Confirm off-eBay display and retention before publishing.
- Which feedback to publish (positive/neutral/negative, automated, empty), and with or without moderation?
- How imports affect `product_review_stats` (eBay feedback is positive/neutral/negative), and handling bundle reviews.

**Out of scope:** scraping, other platforms, writing eBay feedback, coupons/emails for imports. Free tiers only.
