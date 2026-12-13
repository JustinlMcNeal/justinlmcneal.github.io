# Intake: listing creation pipeline (plan 28)

## Summary

The checklist a product must pass before Brain builds an eBay draft. The KK site always counts as a channel. eBay drafts are refused when any check below fails. Amazon and TikTok are later packs (see PACKS.md once phase 4 writes it).

Sources: [README.md](README.md) Phase 1 findings and Decisions, [../01-foundation/DO-NOT-LIST.md](../01-foundation/DO-NOT-LIST.md).

## Current Status

- [x] [DOCS] Intake checklist written (phase 3, 2026-12-13)
- [ ] Draft builder enforces it (phase 6, `_shared/brainListingCreateDraft.ts`)

## Scope

Intake rules for `listing_create_preview`, `listing_create_confirm`, and `listing_create_publish` on `brain-safe-act`.

## Out of Scope

- Calling eBay from this checklist or from preview.
- Inventing a floor price or copying a fee percent here.
- Amazon or TikTok API calls.

## Checklist

### 1. SKU (required)

- [ ] `products.code` is present and non-empty. No code means no draft (site or eBay).

### 2. Landed cost (required)

- [ ] Use `product_variants.unit_cost_override_cents` when set for the variant.
- [ ] Else use `products.unit_cost`.
- [ ] Neither present means the draft is refused. Do not guess a cost.

### 3. Images (in this order)

- [ ] Primary image first.
- [ ] Catalog image second.
- [ ] Then active `product_gallery_images` rows.
- [ ] No generated images. Zero images means the draft is refused.

Note: the existing `buildImageUrlsFromProduct` in `_shared/ebayListingPublishUtils.ts` adds the catalog image before the primary. Plan 28 orders primary first in its own draft builder and does not edit that helper.

### 4. Bundles

- [ ] Attach variant quantity only from `inventory_bundle_rules` where `rule_type = 'virtual_bundle'`.
- [ ] Zero matching rows means the single SKU.
- [ ] Do not edit `virtualBundleChannelQty.ts`.

### 5. Do-not-list (eBay refused, site allowed)

- [ ] `products.ebay_do_not_list` must be exactly `false`. `true`, `null`, or a read error refuses the eBay draft.
- [ ] Do not use `loadEbayDoNotListProductIds` or `isEbayDoNotListProductCode` (both fail open).
- [ ] The SKU may stay on the KK site.

Refused for eBay (DO-NOT-LIST.md):

| Code | Why |
|---|---|
| KK-0025 | Adult / policy risk |
| KK-0034 | Same family |
| KK-0034B | Same family (2-pack) |
| KK-0054 | Same family |
| KK-0033 | Removed / trademark risk |

### 6. Site backorder guard

- [ ] Call `checkSiteBackorderGuard` (`_shared/siteBackorderGuard.ts`) with action `relist`.
- [ ] `flagged` (`site_only_backorder` true) refuses the eBay draft.
- [ ] `unreadable` (a read error) refuses the eBay draft.
- [ ] Backorder / hack-order SKUs stay KK-site only.

### 7. Price

- [ ] Price only through `evaluatePriceFloor` (`_shared/brainPriceFloor.ts`).
- [ ] A `refused` result blocks the priced draft.
- [ ] No fee percent or fixed fee is copied into this file or the draft builder.

## Implementation Notes

- `brain-safe-act` runs the backorder guard and passes `backorderBlocked` into the pure draft builder. The builder does not import the guard.
- Every refusal writes a decision (lever `relaunch`) and makes zero eBay calls.

## Verification Steps

- [ ] Phase 6 self-test: missing code, missing landed cost, refused floor, `ebay_do_not_list` not exactly false, and `backorderBlocked` true each refuse the eBay draft.
- [ ] Phase 6 self-test: zero `virtual_bundle` rows gives the single SKU.

## Final Status

- [x] [DONE] INTAKE.md written. Enforcement lands in phases 6 to 8.
