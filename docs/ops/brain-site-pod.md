# Brain site pod: ops runbook

Plan: [`docs/plans/brain/17-site-pod`](../plans/brain/17-site-pod/README.md) · evidence: [`EVIDENCE.md`](../plans/brain/17-site-pod/EVIDENCE.md) · decisions: [`brain-decision-log.md`](brain-decision-log.md) · profit source: [`PROFIT-SOT.md`](../plans/brain/01-foundation/PROFIT-SOT.md) · channels: [`CHANNELS.md`](../plans/brain/01-foundation/CHANNELS.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md)

## Summary

The site pod feeds KK storefront profit, coupons, reviews, and CTA scans into the daily Pulse, and gives Justin two approve-then-act tools on the Brain page: a **site-only fire sale** (one `promotions` row, undoable) and a **site-only backorder flag** (`products.site_only_backorder`) that blocks marketplace relists and qty raises.

> **Brain proposes; Justin confirms.** Sensors are read-only and propose-only. Fire sales and flags run only from an admin click. Nothing here writes eBay or Amazon, ends a listing, calls Stripe, creates `direct15`, sends SMS, or sends email/push to customers.

## Current Status

- [x] [DONE] Phases 1-10 Done (2026-12-09): sensors wired, guard wired, modes deployed on `brain-ebay-pulse`, column applied, live smoke passed (see [Phase 10 notes](../plans/brain/17-site-pod/README.md#phase-10-notes-2026-12-09)).
- [ ] [TODO] Justin enables the acts in `brain_settings` when he wants them live (see [Settings gate](#settings-gate)). Until then, confirm and flag-on refuse.

## Moving parts

| Piece | Path | Role |
|---|---|---|
| Site sensors | `supabase/functions/_shared/brainSiteSensors.ts` (`runSiteSensors`) | Light, read-only, `proposeOnly`. Emits themes `site_profit`, `site_coupon`, `site_review`, `site_cta`. Never calls `insertDecision`. |
| Pulse wiring | `_shared/brainPulseSensors.ts` (`runAllSensors`), `_shared/brainPulseUtils.ts` (`PulseItem["theme"]`) | Site items ride the existing daily `mode:"store"` run. No new function, no new cron. |
| Levers | `_shared/brainLogCore.ts` `THEME_LEVERS` | `site_profit` → `price`, `site_coupon` → `promo`, `site_review` → `support`, `site_cta` → `promo`. Store is the only decision writer. |
| Backorder guard | `_shared/siteBackorderGuard.ts` | Refuses relist and qty raise for flagged SKUs; lowers toward 0 stay allowed; never ends a listing; fails closed when the flag can't be read. |
| Guard call sites | `_shared/ebayRelistFromProduct.ts`, `_shared/saleChannelSyncEbayTarget.ts`, `sync-ebay-inventory-quantity`, `_shared/saleChannelSyncAmazonTarget.ts`, `sync-amazon-inventory-quantity` | Wired beside the existing `ebay_do_not_list` refuses. |
| Act modes | `_shared/brainSiteActCore.ts` (`runSiteAct`) on `brain-ebay-pulse` | `site_fire_sale_preview`, `site_fire_sale_confirm`, `site_fire_sale_undo`, `site_backorder_flag`. Branch after auth, **before** every other mode and `runAllSensors`. Admin JWT only (cron / service key → 403). |
| Column | `supabase/migrations/20270204_site_only_backorder.sql` | `products.site_only_backorder boolean not null default false`. Applied in phase 9. |
| Brain Site panel | `js/admin/brainSite.js`, Site mount in `pages/admin/brain.html` | Preview / confirm / undo / flag buttons with plain refusal text. |
| Bell links | `js/shared/adminNav.js` `BELL_THEME_PAGES` | All four site themes → `/pages/admin/brain.html#site`. |
| Backorder copy | `js/shared/kkAvailableStock.js` `KK_BACKORDER_WEEKS` | Storefront reads **4–6 weeks** (live since phase 9). |

## Sensors

All read-only. A read error becomes an `info` gap item (`site-*-gap`) instead of throwing. Smoke rows with `payload.is_test` are skipped.

| Item id | Theme | What it reads | When it speaks |
|---|---|---|---|
| `site-profit-30d` | `site_profit` | `v_order_summary_plus.profit_cents`, last 30 days, where `stripe_checkout_session_id` doesn't start with `ebay_api_` / `amazon_` | Always a summary; `warn` when any order is under the ~$2 soft bar. Orders-page profit is the only profit figure. |
| `site-fire-sale-<code>` | `site_profit` | Active site products with stock, price, `unit_cost` | Up to 3 candidates that still clear ~$2 profit after 20% off (card fee 2.9% + $0.30 included). |
| `site-coupon-usage` | `site_coupon` | `promotions` usage, limits, end dates | Active / expiring-in-7-days coupons. |
| `site-coupon-direct15-missing` | `site_coupon` | `promotions.code` | `direct15` (packing-label 15% CTA) has no row. Brain never creates it; Justin checks by hand. |
| `site-review-queue` | `site_review` | `reviews` (`product_id` = `products.code`) | Pending reviews and low ratings. |
| `site-cta-rotation` | `site_cta` | `cta_label_links` / `cta_label_scans` | Scan counts by source; copy / packing-insert rotation notes. |
| `site-backorder-parcel` | `site_cta` / backorder | `products.site_only_backorder` | Parcel ping for flagged hack-order SKUs. Missing column → no item, no throw. |

## CTA is propose-only

- The 15% offer runs through `direct15` (marketplace packing label) and the review unlock (KK orders).
- Brain only proposes rotation of copy and packing-insert notes. It does not change the 15% percent, edit CTA links, or reprint `imgs/packing-label.png`.

## Fire sale

1. On Brain → **Site**, pick a SKU and **Preview** (`site_fire_sale_preview`). It shows sale price, profit after discount, and whether it clears the ~$2 bar.
2. **Confirm** (`site_fire_sale_confirm`) writes one `promotions` row: code `FIRE-<SKU>-<yyyymmdd>-<tail>`, `type` percentage, `scope_type` product, plus one decision (lever `promo`, approved → acted). If the decision write fails, the promotion is deactivated.
3. **Undo** (`site_fire_sale_undo` with `promotion_id`) sets `is_active` false and reverts the decision. It only touches `FIRE-*` rows.

| Option | Default | Range |
|---|---|---|
| `pct` | 20 | 5-50 |
| `days` | 14 | 1-30 |

Refusals: `product_inactive`, `no_site_stock`, `profit_unknown`, `soft_bar_not_cleared`, `fire_sale_already_active`, `act_type_disabled`, `daily_cap_unconfigured`, `settings_unavailable`. No eBay markdown path exists here (that's plan 16).

## Backorder flag

- **Hack-order SKUs are KK site only.** Flag them with `site_backorder_flag` (`on: true|false`). Zero stock alone never sets the flag.
- **Flag-on refuses** while an eBay or Amazon listing is live or unreadable (`ebay_listing_active`, `amazon_listing_active`, `marketplace_read_failed`). End the listing by hand first; Brain never ends one.
- Each change writes a decision (lever `qty`).
- With the flag on, the guard returns `refuse_relist_site_only_backorder` / `refuse_qty_raise_site_only_backorder` (409 / `skipped`). Unreadable flag → `refuse_*_flag_unreadable`. Lowers toward 0 still pass (`qty_lower_allowed`) so plan 04 can zero an accidental live listing.
- `ebay_do_not_list` still fails closed separately. Do-not-list SKUs may sell on the site.

### Backorder copy

Storefront wait copy is locked at **4–6 weeks** (owner, 2026-12-06): ~7 days door time plus a consolidated parcel. Change it only in `KK_BACKORDER_WEEKS`; `rg "3–4 week"` should find nothing.

## Settings gate

Confirm and flag-on fail closed until Justin sets these in `brain_settings`:

- [ ] `acts_enabled` true
- [ ] `act_type_enabled.site_fire_sale` and `act_type_enabled.site_backorder_flag` true
- [ ] `daily_caps.site_fire_sale` and `daily_caps.site_backorder_flag` set

Undo and flag-off only need readable settings.

## Out of Scope

- SMS stays **off** (`send-sms`, `sms-*` untouched; deprioritized per FISCAL).
- eBay markdown, ads, or ending listings; Amazon enablement; social creative.
- New edge functions (100-function cap) or edits to `brain-safe-act`, `ebay-manage-listing`, `ebay-manage-ads`.

## How to run things

Run from the repo root on Justin's PC. Never `supabase db push`; never `supabase functions download` in the repo root.

| Task | Command |
|---|---|
| Self-tests (Node 24, no Deno) | `node scripts/brain/17-site-pod-p2-selftest.mjs`, `-p3-`, `-p5-`, `-p6-`, `-p7-selftest.mjs` → exit 0 |
| Daily path | Existing pulse `mode:"store"` cron. Manual: `node scripts/supabase/invoke-brain-pulse.mjs --mode store` (add `--dry-run` to preview). |
| Column check | `node scripts/supabase/brain-exec-sql.mjs` with a SELECT on `information_schema.columns` for `products.site_only_backorder` |
| Redeploy | `supabase functions deploy brain-ebay-pulse --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Sync/relist functions keep gateway `verify_jwt=true` (deploy without `--no-verify-jwt`). |

## Verification Steps

- [x] Unauthenticated POST to `brain-ebay-pulse` with a site mode → 401 (phase 9)
- [x] Fire sale created and undone; flag set and cleared; no marketplace qty change (phase 10)
- [ ] Re-run after any edit to the guard, sensors, or act core: self-tests above exit 0

## Rollback

1. Undo any live fire sale from the Site panel (or set the `FIRE-*` row `is_active` false).
2. Clear flags (`on: false`). The column can stay; default false is harmless.
3. Turn `act_type_enabled` off for `site_fire_sale` / `site_backorder_flag` to stop new acts.
4. To drop site items from Pulse, remove `runSiteSensors` from `runAllSensors` and redeploy `brain-ebay-pulse`. Decisions stay as history; never DELETE `brain_decisions`.
