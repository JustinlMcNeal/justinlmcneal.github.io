# Web 02 — eBay feedback as site reviews — phases

PARKED: do not start any phase until Justin resumes this plan.

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Access check, schema and sync | Parked | — | solo | Resolve gates; build and test import | Import and privacy tests pass | Publish anything |
| 2 | Product page and admin Orders | Parked | 1 | solo | Show imported reviews in both places | UI checks pass | Expose buyer or order data |
| 3 | Tests and gated launch | Parked | 2 | solo | Backfill, schedule and publish | Live checks pass; indexes closed | Launch without Justin |

## Phase 1 — Access check, schema and sync

**Goal:** Resolve the README open questions, then build a repeatable, private import.

**Files:** New migration in `supabase/migrations/`; new `supabase/functions/ebay-sync-feedback/`; `supabase/functions/_shared/ebayUtils.ts`; `supabase/functions/ebay-refresh-token/index.ts`; the existing eBay consent flow (locate it before editing); a matching self-test in `scripts/`. Reference only: `supabase/migrations/20260226_create_reviews.sql`, `supabase/migrations/20260226_product_review_stats.sql`, `supabase/functions/ebay-sync-orders/index.ts`.

**Do:**
- Re-check eBay's API docs and license, record Justin's decisions, and confirm the feedback scope. If re-consent is needed, request the read-only scope while keeping all existing scopes working.
- Check the live schema. `reviews` originally requires `order_session_id`, `reviewer_email` and a 1–5 `rating`, with unique (`order_session_id`, `product_id`), and approved rows are publicly readable. Add `source` (existing rows default to site reviews) and eBay fields/links. Allow nullable email and rating only for eBay imports, enforce uniqueness per eBay feedback ID, and preserve existing site-review constraints.
- Keep order-line links private from anonymous visitors, for example in a separate admin/service-only table. Check existing RLS, grants and views; test as anon.
- Fetch all pages with `limit` 25–200 and `filter` including `showAutomatedFeedback:true`. Keep feedback received as seller from buyers plus verified eBay automated entries; confirm filter behavior (`role:BUYER`) on a sample.
- Match `orderLineItemId` to `line_items_raw.stripe_line_item_id` = `ebay_li_<id>`; verify the ID formats on real data rather than assuming they match. Use that line's `product_id`; fall back to an exact `ebay_listing_inventory_cache` item ID, then exact SKU including bundle suffixes (for example `KK-0067B`). Leave unmatched or conflicting entries unpublished for admin review.
- Store the returned comment text, including eBay's automated text, and mark automated entries. For empty comments use the behavior chosen by Justin; never present invented text as the buyer's. Hide comments removed by eBay policy.
- Periodically reconcile a full successful fetch for revisions, replacements and deletions. Never delete imports after a failed or partial fetch.

**Do not:** Save or log raw responses, `providerUserDetail` identity data or images. No fuzzy title matching, scraping, eBay write calls, coupons, review requests or emails. Don't break existing eBay token refreshes.

**Exit check:** Offline tests with fixtures cover pagination, duplicate runs, variation and bundle SKUs, unmatched items, automated and empty feedback, revisions, deletions and failed fetches. Migration test shows existing site reviews unchanged. A redacted read-only sample confirms access and ID matching. No buyer identity appears in stored data or logs.

## Phase 2 — Product page and admin Orders

**Goal:** Display imported reviews on products and on the exact admin order line.

**Files:** `js/product/reviewSection.js`; `js/home/reviewsCarousel.js`; `js/pages/reviews/reviewsApi.js`; `js/pages/reviews/reviewsRender.js`; `js/reviews/index.js`; `js/admin/reviews/index.js`; `js/admin/lineItemsOrders/api.js`, `renderTable.js`, `workspace.js`, `dom.js`. Also check any pre-rendered product pages and JSON-LD added by `web/01-seo-search-console`.

**Do:**
- Render approved eBay rows as escaped text labeled **eBay review**, instead of `reviewer_name` or the "Verified Buyer" fallback. Keep native site reviews unchanged. Show stars and update stats only as decided in Phase 1.
- Let admin moderate and hide imported reviews.
- Admin Orders currently counts reviews by joining `reviews.order_session_id` to the order's `stripe_checkout_session_id`. Add imported reviews to the count, to both the Has Reviews and No Reviews filters, and to the specific line in order details, preserving platform and date filters.

**Do not:** Expose buyer identity or eBay order/line IDs in public HTML, API responses or structured data. Don't issue coupons or email buyers. Start from the latest main, since other work may have changed admin Orders.

**Exit check:** Tests show an eBay review with only its label and text on a multi-line order's correct line; Has Reviews/No Reviews combined with platform and date filters return correct rows; hidden and unmatched reviews stay off public pages; native reviews still render as before.

## Phase 3 — Tests and gated launch

**Goal:** Backfill and turn on the import, then publish when Justin approves.

**Files:** The files above; a cron migration for the daily job; `supabase/config.toml` if the new function needs registration; `REVIEW-SYSTEM.md`; this plan and its indexes.

**Do:** Run the review, sync and admin Orders tests. Apply the migration and deploy. Run a dry run, then backfill without publishing. Compare counts and samples with eBay. After Justin approves, enable the daily authenticated job and public display. Update `REVIEW-SYSTEM.md` and close the indexes.

**Do not:** Start before the eBay terms question is resolved. Don't publish before Justin's approval or send customer notifications.

**Exit check:** Dry-run and backfill counts match the eBay data (matched, unmatched and hidden accounted for); a second run creates no duplicates; a live product page and admin order show the same imported review; an anonymous query returns no buyer or order identifiers. Record results and mark this plan and both indexes Done.
