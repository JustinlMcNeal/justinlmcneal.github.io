# KK Brain reviews and UGC — runbook

## What is live

- Views `v_brain_review_sentiment` and `v_brain_review_coupons` (admin / service role only; no email, name, phone or coupon codes).
- Table `brain_review_tests` (one shop-wide timing test; act-log RLS). Not `brain_experiments`.
- `brain-ebay-pulse` `mode:"score"` copies sentiment into `why.review_sentiment` (no weight change).
- `brain-ebay-pulse` `mode:"review_quality"`: one propose-only bell per low-rated SKU per ET day, theme `quality`, lever `supplier`. Says stop restock and find a better supplier. Never ends a listing or writes stock.
- `send-review-request`: a `session_id` (delivery) call waits until the order is older than `delay_days`.
- Admin: Brain > Tools > Reviews section (`js/admin/brain/reviews.js`).

## Commands

| Task | Command |
|---|---|
| Counts | `node scripts/supabase/brain-exec-sql.mjs --query "..."` (set `request.jwt.claims` role service_role first; views return 0 rows otherwise) |
| Low-rating check (no writes) | `node scripts/supabase/invoke-brain-pulse.mjs --mode review_quality --dry-run` |
| Low-rating bell | `node scripts/supabase/invoke-brain-pulse.mjs --mode review_quality` |
| RLS audit | `node scripts/supabase/brain-exec-sql.mjs --audit-rls brain_review_tests --views v_brain_review_sentiment,v_brain_review_coupons` |
| Selftests | `node scripts/brain/35-reviews-and-ugc-p2-selftest.mjs` (also p3, p4) |

## Never

- Never invoke `send-review-request` by hand (`verify_jwt` false, no auth check; a `batch: true` body can send SMS).
- No coupon or gift for eBay/Amazon reviews; no coupon percent raise here (plan 34 owns the 15% QR path).
- No listing end, no stock write from a low rating.

## UGC handoff (plan 22)

Plan 22 reads approved photo reviews only:

```sql
select product_id as product_code, photo_url, rating, created_at
from public.reviews
where status = 'approved' and photo_url is not null and btrim(photo_url) <> ''
order by created_at desc;
```

Do not select `reviewer_email`, reviewer name or phone. `v_brain_review_sentiment.photo_count` shows which codes have photos. No UGC generation in plan 35; generation waits for plan 22's gate.
