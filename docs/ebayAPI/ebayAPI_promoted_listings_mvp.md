# eBay Promoted Listings General MVP

**Status:** Implemented (2026-08)  
**Edge function:** `ebay-manage-ads`  
**Migration:** `supabase/migrations/20261113_ebay_promoted_listings_mvp.sql`

## What shipped

- Shared CPS campaign (`KK Promoted General`) via Marketing API `ad_campaign`
- Per-listing promote on/off + fixed ad rate (2–100%) from **Admin → eBay Listings → Edit**
- DB cache: `products.ebay_ad_id`, `products.ebay_ad_rate_pct`, `products.ebay_ad_synced_at`
- Config: `ebay_marketing_config` (campaign id/name/default bid)
- Est Profit prefers **live** `ebay_ad_rate_pct`; page ad-rate filter remains assumed fallback

## Actions (`ebay-manage-ads`)

| Action | Purpose |
|--------|---------|
| `ensure_campaign` | Find/create shared CPS campaign |
| `get_listing_ad` | Read ad for listing across all non-ended campaigns |
| `sync_listing_ad` | Pull live ad into product row (any campaign) |
| `set_listing_ad` | Create/`update_bid` on FIXED; if listing is on a DYNAMIC campaign, remove there and create under `KK Promoted General` |
| `remove_listing_ad` | Delete ad from whichever campaign owns it |

**Note:** eBay allows only one Promoted Listings General ad per listing. Seller Hub “Dynamic” campaigns cannot accept `update_bid` (error 35113), so set migrates those listings onto the KK FIXED campaign.

## Ops / access

1. eBay Developer → app keyset must include scope `sell.marketing`
2. Admin → Settings → reconnect eBay (re-consent with marketing scope)
3. Seller must be eligible for Promoted Listings General in Seller Hub

If `ad_campaign` returns **403 Access denied**, marketing scope/eligibility is missing. Discount endpoints (`/promotion`) can still work without full Promoted Listings campaign access.

## Out of scope (later)

- Priority (CPC) campaigns
- Revenue-based budget cap + daily pause CRON
- ROAS performance dashboard / `ebay_ad_performance` snapshots
