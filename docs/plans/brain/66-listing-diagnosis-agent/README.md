# KK Brain — listing diagnosis and listing agent

**Goal:** Diagnose every active eBay listing once a day, name the one shortfall, let KK Listings confirm or change that lever from the data, and let the existing optimizers write only that lever, including the matching KK site price or site photo when the same product is on the site.

**Done when:** Every active eBay listing, including each variation group as one listing, has a daily diagnosis with a named cause and lever; a sold listing with labeled negative profit names the cause; the 4:00, 4:30, and 6:15 runs write only the named lever for listings inside the ranked cap; a missing diagnosis holds those listing writes; Performance shows each listing’s diagnosis; exceptions land on what-needs-me; a dry run writes nothing; one live night is recorded; KK Listings exists only after the gated create, reports to Smojo, and never writes a listing itself; every PHASES row is Done.

**Status:** Done (2026-12-20)

**Interview status:** Locked (2026-12-16).

**Auto-chain:** off

**Gated phases:** 23, 24, 25, 26, 27, 28

**Auto-run-gated:** on

Update 2026-12-20: Justin explicitly approved gated Phases 23–28 all the way through (apply/deploy/cron, dry-run proof, live night, KK Listings bot creation, review trial, scoped push + close); Auto-run-gated turned on.

Apply, deploy, cron, dry-run proof, the live night, bot creation, the bot trial, and the scoped push wait for Justin’s go in that chat. Standing go does not cover a marketplace write, bot creation, or a push to `main`.

**Depends:** Plans 07, 16, 38, 42, 45, 48, 49, 51, 53, 54, 57, 58, 61, 62, 63, and 65 Done. Plans **67** and **64** must be Done before phase 1.

**Amendment 2026-12-20 (owner, with plan 67):** Diagnosis names causes in funnel order. First visibility (`low_impressions`, `category_or_specifics`), then click (`low_ctr`), then conversion (views with few sales). A healthy step is skipped. A listing with strong CTR on low impressions gets a conversion lever and is also flagged for visibility. A listing with about 200+ page views in 30 days and almost no sales may name a conversion lever before click. Profit causes (`under_floor`, `ad_cost`, `label_cost`, `fees`) still come first when a labeled sale lost money. A lever whose experiment the plan 67 start gate would refuse is not named; the diagnosis names `visibility_first` instead. Phase 2 `CAUSES.md` must encode this order. Plan 20 Brain 1.0 close is not a dependency. Plan 41 stays parked and later creates only KK Support.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · crew [`../41-crew-specialist-bots/`](../41-crew-specialist-bots/) · routing [`../38-crew-bots-and-mobile/ROUTING.md`](../38-crew-bots-and-mobile/ROUTING.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md) · floor [`../65-true-profit-floor/`](../65-true-profit-floor/) · text [`../49-listing-text-optimizer/`](../49-listing-text-optimizer/) · photos [`../51-listing-photo-optimizer/`](../51-listing-photo-optimizer/) · price/ads [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/) · visibility [`../61-ebay-visibility-triage/`](../61-ebay-visibility-triage/) · family [`../64-family-listing-learning/`](../64-family-listing-learning/) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why

The current optimizers run at fixed Eastern times and each rank their own lane. A listing can be losing money from ads, postage, or a price under the floor while a different listing receives that night’s title rewrite. Plan 41 only names a future Listings/Merch caller of the existing paths. It does not build a daily diagnosis.

The locked loop is:

1. Cron writes one diagnosis for every active eBay listing.
2. Smojo reviews that diagnosis until KK Listings exists. After the gated create, KK Listings reviews it once a day.
3. The existing optimizers execute only the named lever, under the current auto flags, floors, caps, churn, one open experiment, kill switch, and do-not-list.

KK Listings never writes the listing. Rules stay the write authority. The agent’s job is the cause, the lever, and the rank.

## Not this plan

- Creating KK Support, Content/Marketing, or a third crew bot. Plan 41 creates Support.
- Site-only products that have no active eBay listing.
- Amazon, Walmart, TikTok Shop, or social.
- Revive end or relist. Plans 50 and 58 keep that path.
- Seller-initiated offers. Plan 42 keeps that path.
- Quantity sync writes. Plan 48 keeps stock writes. Diagnosis may name a stock mismatch and must not invent a quantity.
- Changing the $2 floor, the scaled daily caps, or the 14-day churn rule.
- A V2 or later version of this loop. This plan is the only version.
- Starting implementation while plan 64 is still Active.

## Locked decisions (owner 2026-12-16)

| Topic | Decision | Date |
|---|---|---|
| Shape | Cron diagnosis first. The listing agent sits on that record. Existing optimizer clocks stay the write windows. | 2026-12-16 |
| Agent | Plan 66 creates **KK Listings**. Plan 41 later creates only KK Support. Until KK Listings exists, Smojo reads the diagnosis. | 2026-12-16 |
| Talk path | Justin talks only to Smojo. KK Listings reports to Smojo. | 2026-12-16 |
| Bot create | Standing orders and the Smojo path ship first. Bot creation is gated and waits for Justin’s go. | 2026-12-16 |
| Wake | Once a day, after diagnosis and before the 4:00 AM title window. KK Listings never writes a listing. | 2026-12-16 |
| Lever change | The agent may change the named lever only with a recorded data reason. Safety gates still block the write. | 2026-12-16 |
| Rank | Diagnosis ranks the catalog by expected profit. The agent may reorder. Existing caps stop the night. | 2026-12-16 |
| Writes | If that family’s auto flag is on, the existing safe path writes. If auto is off, the path drafts for Smojo. | 2026-12-16 |
| Fail closed | A failed diagnosis pass, or any active eBay listing without that day’s diagnosis, holds title, photo, price, ads, Best Offer, site price, category, specifics, multi-buy, and pack writes. Quantity sync, revive, seller offers, and listing create keep their own paths. | 2026-12-16 |
| Usage | At 70% weekly usage, or in away mode, the agent skips. Diagnosis still runs. Writes use the diagnosis lever and the existing rule gates. The skipped review cannot reorder or change a lever. | 2026-12-16 |
| Channels | Active eBay listings, including variation groups as one listing. Matching KK site price and site photo only when that product is also on the site. Site-only products stay out. | 2026-12-16 |
| Levers | Price, ads, Best Offer, title, description, photos, category, item specifics, multi-buy, and pack. | 2026-12-16 |
| Experiment | One listing, one lever, one open experiment. | 2026-12-16 |
| Unlabeled sale | A sale with unknown label cost is not a loss yet. Profit-cause levers wait. Visibility, stock, and open-experiment holds can still be diagnosed. | 2026-12-16 |
| Family freeze | A plan 64 freeze wins for that lever. Diagnosis may name a different unfrozen lever on that sibling. | 2026-12-16 |
| Surface | Performance shows the diagnosis. What-needs-me shows exceptions. Activity records the named cause and the write. | 2026-12-16 |
| Schedule | Diagnosis at 3:15 AM ET. Review at 3:40 AM ET. Title 4:00, photos 4:30, price/ads/Best Offer/site price 6:15. Phase 1 names the live multi-buy, pack, and visibility clocks. | 2026-12-16 |
| Schema | Prefer a diagnosis table. Phase 1 names the next free migration prefix and does not take a prefix plan 64 has claimed. | 2026-12-16 |
| Edge | No new Edge function. Diagnosis and review are `brain-ebay-pulse` modes. Writes stay on existing `brain-safe-act` paths. | 2026-12-16 |
| Protected | Do-not-list fail closed. Backorder stays site-only. Live adult-coin freeze is confirmed in phase 1. 2026-12-16 operating freeze: KK-0025, KK-0034, KK-0034B, KK-0054. Sellable coins stay ordinary listings. | 2026-12-16 |
| Never | No listing end, no spend, no customer message, no scraping, no qty invention, no agent listing write. | 2026-12-16 |

## Cause contract

Phase 2 writes `CAUSES.md`. Diagnosis must be able to name at least: `under_floor`, `ad_cost`, `label_cost`, `fees`, `thin_profit_hold`, `low_ctr`, `low_impressions`, `category_or_specifics`, `stock_mismatch`, `open_experiment`, `label_pending`, and `healthy`. A labeled losing sale must not close as `healthy`. Thin profit may cut ads or hand off to multi-buy or pack. It must not cut price. An under-floor price raises toward the floor inside the existing 10% move and caps.

## Parallel chats

```text
OK:   same Parallel letter, Depends met, different primary files, up to 3 chats
NOT:  solo beside anything; shared pulse / safe-act / Performance files in one wave
```

## Phase 1 findings

Recorded 2026-12-20 (read-only; no SQL applied, no deploy, no listing write).

- **Gate:** Plan 64 README `Done (2026-12-20)` and all 13 of its PHASES rows Done; plan 67 Done. Justin promoted plan 66 in commit `ea361f1`. README, `docs/plans/brain/README.md`, `docs/plans/README.md`, and `docs/plans/roadmap.md` all show plan 66 **Active**. README locks unchanged.
- **Active eBay listings:** `products.ebay_status = 'active'` has 48 rows and 48 distinct `ebay_listing_id` (none null): 26 single listings + 22 variation groups (each group is one product row with its own `ebay_item_group_key`). So the daily diagnosis expects **48 rows**, one per listing or group. 0 active rows are `ebay_do_not_list`; 0 are `site_only_backorder`.
- **Live clocks (pg_cron, UTC; two hours cover DST; ET in winter):**
  - Title/description: `brain-listing-text-optimize-daily` `0 8,9 * * *` = 4:00 AM ET (`listing_text_optimize`).
  - Photo: `brain-listing-photo-optimize-daily` `30 8,9 * * *` = 4:30 AM ET (`listing_photo_optimize`).
  - Price/ads/Best Offer: `brain-price-offer-optimize-daily` `15 10,11 * * *` = 6:15 AM ET (`price_offer_optimize`).
  - Visibility: `brain-visibility-probe-nightly` `15 6,7 * * *` = 2:15 AM ET (`visibility`, probe + triage decisions).
  - Multi-buy: no own cron; `runQtyMultiBuyAuto` runs inside `evaluate` on `brain-experiment-eval-daily` `0 7,8 * * *` = 3:00 AM ET (flag `ebay_multibuy_auto`).
  - Pack: `brain-bundle-listing-create-daily` `30 9,10 * * *` = 5:30 AM ET (`bundle_listing_create`, plan 53).
  - Inputs: `brain-traffic-import-nightly` 1:30 AM ET, `brain-sku-score-nightly` 2:00 AM ET.
- **Current optimizer pickers:** text `buildNightlyCandidates` (`_shared/listingTextOptimizeNightly.ts`); photo `runImageAutoPick` (`_shared/listingPhotoOptimize.ts`); price `buildPriceNightlyCandidates` (`_shared/priceOfferOptimizeNightly.ts`); visibility `selectVisibilityDecisions` (`_shared/brainVisibilityMode.ts`); multi-buy `_shared/brainQtyMultiBuyAuto.ts` / `brainQtyMultiBuyCore.ts`; pack `decidePack` (`_shared/bundleListingCreateCore.ts`). Caps: `_shared/optimizerDailyCap.ts`.
- **Readers:** Performance = `js/admin/brain/performanceRows.js`, `performanceRender.js`, `performanceExpand.js`, `performanceChart*.js` (reads `v_brain_activity`, `brain_notifications`). Activity = `js/admin/brain/activity.js`, `activityCopy.js`, `activityChoices.js` (reads `brain_notifications`). What-needs-me = the `needs_me` bucket in `js/admin/brain/activityBucket.js` (plus `today.js`, `activityBell.js`).
- **Adult-coin freeze:** live. KK-0025, KK-0034, KK-0034B, KK-0054 are all `ebay_do_not_list = true` and not active (not_listed / draft). Code freeze `FROZEN_COIN_SKUS` in `_shared/brainReviveCore.ts` and `FROZEN_COIN_CODES` in `_shared/bundleListingCreateCore.ts`. Separate plan 64 family freeze: KK-0067, KK-0069, KK-0067-0069B are `teach_only` (active, never receive writes); KK-0067B `excluded`.
- **Migration prefix:** highest repo file is `20270253_brain_experiment_data_stops.sql` (plan 67). `20270251` was reserved by plan 65 and never used. `20270254` is claimed by plan 68 and `20270255` by plan 69. **Next free prefix for plan 66: `20270256`.** Plan 64 used `20270252` and has not claimed `20270256`.
- **Reusable views:** yes. Score: `brain_sku_scores`, `v_brain_sku_scores_heat`. Traffic: `brain_ebay_listing_traffic`, `v_brain_traffic_summary` (impressions, views, CTR, conversion 30/90d), `v_brain_visibility_triage` (cohort, lost clicks). Floor: no floor view; reuse `_shared/brainPriceFloor.ts` with inputs from `v_brain_label_cost` and product CPI. Label/profit: `v_brain_label_cost`, `v_brain_sku_profit_unit` (settled profit per unit), `v_brain_order_profit_parts` (`label_status`, ad fee, label cost). Listing state: `v_brain_listing_health`. Family: `brain_family_members` / `brain_family_patterns` / `brain_family_refusals`.

## Phase 12 note

- Multi-buy (`brainQtyMultiBuyAuto.ts`) and pack (`bundleListingCreate.ts`) now gate through `_shared/listingDiagnosisMultiBuyPackConsumer.ts`. Qty lower/sync, revive and seller offers are not gated. Selftest: `node scripts/brain/66-listing-multibuy-pack-consumer-selftest.mjs`.
- Clock order: multi-buy runs inside `evaluate` at 3:00 AM ET, before diagnosis (3:15) and review (3:40), so it finds no same-day diagnosis and holds (fail closed) until its clock runs after 3:40 AM ET. Pack (5:30 AM ET) is after review. Phase 21/22 should settle the multi-buy clock.

## How to execute

1. Leave Status **Not started** until plan 64 is Done and Justin promotes plan 66.
2. Implementation is one phase per chat: `Do KK brain/listing-diagnosis-agent phase N`.
3. Gated phases 23–28 wait for Justin’s go in that chat.
4. Close marks this README, both plan indexes, and the roadmap Done. It does not start plan 41.

## Amendments

| Date | Plan | Amendment |
|---|---|---|
| 2026-12-20 | `brain/68-listing-photo-coverage` | Added `photo_coverage` cause sourced from `brain_photo_coverage`; coverage adds are non-experiment fixes and are exempt from the missing-diagnosis hold. |
