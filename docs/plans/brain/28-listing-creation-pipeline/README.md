# KK Brain — listing creation pipeline

**Goal:** From an admin product, build channel drafts (eBay now, the KK site always, Amazon and TikTok only as later packs), require a SKU and a landed cost, run the policy guard, and create on eBay only after Justin approves on his phone.

**Done when:** A coverage view answers "listed everywhere?" per SKU; a draft refuses when landed cost or the plan 16 floor module is missing, or when do-not-list or backorder blocks eBay; one gated smoke creates an eBay draft via `create_item` and `create_offer` and then removes it with `discard_draft` or `delete_item`; a second gated smoke publishes one owner-picked SKU; the decision log has both acts; no new edge function was added.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 12, 13, 14

Gated phases apply SQL, deploy `brain-safe-act`, and perform the live eBay create, undo, and publish. Workers write files only. Auto runs 12-14 with Justin's go.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · channels [`../01-foundation/CHANNELS.md`](../01-foundation/CHANNELS.md) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · create path [`../../../supabase/functions/ebay-manage-listing/index.ts`](../../../supabase/functions/ebay-manage-listing/index.ts) · relist [`../../../supabase/functions/relist-ebay-from-product/index.ts`](../../../supabase/functions/_shared/ebayRelistFromProduct.ts) · publish helper [`../../../supabase/functions/_shared/ebayListingPublishUtils.ts`](../../../supabase/functions/_shared/ebayListingPublishUtils.ts) · floors [`../16-pricing-ads-acts/`](../16-pricing-ads-acts/) · guard [`../27-policy-guard/`](../27-policy-guard/)

## Why

CHANNELS.md says every sellable SKU goes to the KK site, eBay, and Amazon when Amazon is live. Today create is a hand path through `ebay-manage-listing` (`create_item`, `create_offer`, `publish`) and ended listings go through `relist-ebay-from-product`. Policy, floor price, bundle variants, and a coverage report are not one checklist. This plan drafts, asks, then uses those existing tools.

## Not this plan

- Rewriting a live title (plan 14) or generating photos (plan 29).
- A new edge function, or edits to `ebay-manage-listing` / `ebay-manage-ads`.
- Amazon or TikTok API calls. Packs are documents until those pods are open.
- Publishing a do-not-list SKU, a site-only backorder SKU, or a SKU with no landed cost.
- Auto-publish. Confirm each step. End-listing stays human. Undo after publish is a human `withdraw`, not an automatic end.
- Etsy. That account is banned.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 14, 15, and 27 Done before phase 1 promotes. Plan 16's `_shared/brainPriceFloor.ts` is required for a priced draft. If that file is missing, the builder refuses a price. It does not invent 13.25% + $0.40 in a second copy. |
| Modes | On `brain-safe-act`: `listing_create_preview`, `listing_create_confirm`, `listing_create_undo`, `listing_create_publish`. Admin JWT. Kill switch, caps, and the policy guard fail closed. |
| Create | Confirm calls `create_item` then `create_offer` and stops. Publish is its own confirm. Preview does not call eBay. |
| Undo | Before publish, `discard_draft` or `delete_item` (phase 1 picks the one that removes a draft). After publish, no automatic withdraw. |
| Relist | Use `relist-ebay-from-product` only when the coverage row says the listing ended and the relist helper's own action is `ready_to_relist`. Never for `ebay_do_not_list` or site-only backorder. |
| Intake | SKU (`products.code`) and landed cost (`product_variants.unit_cost_override_cents` or `products.unit_cost`) required. Images in order: primary, catalog, then active `product_gallery_images`. No generated images. |
| Site | A product that is sellable on the site counts as listed on the site. No extra site API. Adult coins in DO-NOT-LIST.md may stay on the site and must not get an eBay draft. |
| Bundles | If plan 15 left a candidate helper or `inventory_bundle_rules`, attach variant qty. If not, draft the single SKU and say bundles were skipped. |
| Shipping | Confirm lets `ebay-manage-listing` use its existing policy env fallback. Preview does not read or print those env values. |
| Coverage | View `v_brain_listing_coverage`: site, eBay `ebay_status`, Amazon only if phase 1 names a real column, TikTok false until plan 23. security_invoker, no anon grant. |
| Phone | Preview bell shows before/after and one Confirm. The products panel stacks at 360px. Large buttons. |
| Usage | Draft build is light. Publish is a gated act, not a cron. |
| Log | Every preview, confirm, undo, and publish writes a decision (`lever` `listing_create`) and honors plan 09 caps. New act type ships off in `brain_settings` until phase 13's smoke passes, then phase 14 may use it for the one publish. |

## Constraints

- Workers never call eBay, apply, deploy, or print policy ids.
- `pages/admin/products.html` and any new admin JS go live on push. The mount phase does not push. The gated deploy phase pushes only if Justin's go includes the page.
- Do not edit `brainPulseSensors.ts`, `brain-ebay-pulse`, `js/shared/adminNav.js`, `ebay-manage-listing`, or `ebay-manage-ads`.
- Do not run beside another plan that is editing `brain-safe-act`.

## Open owner questions

| Question | Default if owner shrugs |
|---|---|
| Does the first smoke publish? | No. Phase 13 creates a draft and removes it. Phase 14 publishes one SKU you pick. |
| Floor module not in the tree yet? | Refuse the priced draft. Do not copy plan 16's formula. |
| Amazon and TikTok in this plan? | No. PACKS.md only. No API calls. |
| Do-not-list coins on the site? | Yes, site coverage may be true. eBay create is refused. |

## Shared files

Edits `supabase/functions/brain-safe-act/index.ts` and `pages/admin/products.html`. Adds `_shared/brainListingDraft.ts` and `js/admin/products/listingDraft.js`. Calls `ebay-manage-listing` and, when the row is an ended listing, `relist-ebay-from-product`. Does not edit those functions, `js/shared/adminNav.js`, `brain-ebay-pulse`, `brainPulseSensors.ts`, or `ebay-manage-ads`.

## Parallel chats

```text
OK:   phases 2, 3, and 4 (all P, different files) after phase 1
NOT:  solo beside anything; this plan beside any other editor of brain-safe-act
```

Up to 3 chats. See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## How to execute

1. Leave Auto-chain off until Justin promotes the plan.
2. `Do KK brain/listing-creation-pipeline phase N` — one phase per chat, from [`PROMPTS.md`](PROMPTS.md).
3. Mark a PHASES row Done only when its Exit is true.
4. Phases 12-14 wait for Justin's go and are run by Auto.
5. The close phase sets Status Done (date) here, in `docs/plans/README.md`, in `docs/plans/brain/README.md`, and on the roadmap row.

## ENDGAME notes

Depends in the map are 14, 15, and 27. Price still needs plan 16's module; this plan refuses rather than inventing a floor, and it does not add 16 as a hard Depends. The map's gate is marketplace writes. This README also gates the view apply and the `brain-safe-act` deploy. Plan 24 is not the final close. ENDGAME's phase-count paragraph still stops at plan 24.
