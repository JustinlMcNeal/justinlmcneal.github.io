# KK Brain — true $2 profit floor

**Goal:** Make every automatic price, ad, Best Offer, seller-offer, multi-buy, pack, and site-price write refuse a sale that would leave less than $2 after conservative landed cost, fees, ads, and label, then raise listings already under that floor inside the existing caps, and never cut price because profit is thin.

**Done when:** The hard floor uses the highest active variant landed CPI, the higher of the weight-tier label estimate and that SKU’s paid-label average or last paid label, and a minimum margin of `max($2.00, 10% of that landed CPI)`; KK-0059 Yellow at $12.35 with 10% ads, $3.29 landed, and a $5.97 label fails the floor in the selftest; a live price under the new floor raises toward the floor inside the 10% move cap and daily caps, with undo and one experiment; thin or negative labeled profit holds price and may cut ads or hand off to multi-buy, pack, title, or photo, and never lowers through the floor; eBay experiment and 90-day profit windows ignore orders whose label cost is still unknown; a 47-SKU dry audit is in `EVIDENCE.md`; gated deploy and restored smoke are recorded; every PHASES row is Done.

**Status:** Done (2026-12-16)

**Auto-chain:** off

**Gated phases:** 9, 10, 11

**Auto-run-gated:** off

**Depends:** Plans 16, 25, 42, 45, 47, 53, 54, 58, 60 Done. Plan 63 may stay Active; this plan must not run beside plan 63 while both edit `brain-ebay-pulse` or `brain-safe-act`. Plan 64 family learning stays a separate draft and is not a dependency.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`FLOOR-AUDIT.md`](FLOOR-AUDIT.md) · [`EVIDENCE.md`](EVIDENCE.md) · ops [`../../../ops/true-profit-floor.md`](../../../ops/true-profit-floor.md) · price/ads [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/) · pricing acts [`../16-pricing-ads-acts/`](../16-pricing-ads-acts/) · profit SOT [`../25-profit-sot-audit/`](../25-profit-sot-audit/) · experiments [`../45-experiment-review/`](../45-experiment-review/) · labels [`../60-ebay-label-cost-cut/`](../60-ebay-label-cost-cut/) · multi-buy [`../58-autonomous-revive-qty-promos/`](../58-autonomous-revive-qty-promos/) · packs [`../53-bundle-listing-create/`](../53-bundle-listing-create/) · seller offers [`../42-seller-initiated-offers/`](../42-seller-initiated-offers/) · do-not-list [`../01-foundation/DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · fiscal bar [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md) · roadmap [`../../roadmap.md`](../../roadmap.md) · domain index [`../README.md`](../README.md) · top index [`../../README.md`](../../README.md)

## Why (owner interview 2026-12-16)

KK-0059 is the example, not a one-listing repair. The yogurt Yellow charm sold at $12.35 after the Brain cut $12.99 → $12.35. Earnings after fees and ads were $8.86. Yellow landed CPI is $3.29, so profit before postage is $5.57. The last paid Ground Advantage label on that SKU was $5.97. After that label the sale is about -$0.40.

The live Brain allowed the cut because plan 54’s hard floor leaves $1.00 after a product-level landed CPI of $1.91 and a 10 g label estimate of $4.85. `priceTarget` also lowers when 90-day units are 0 or profit per unit is under $2. eBay experiment scoring treats `finance_status = complete` as settled even when label cost is still $0, so the sale can look like a $5.57 win before postage. One losing labeled sale does not revert. Inconclusive leaves the lower live.

That is the wrong shop goal. Sales that lose money after a real label are not a win. The floor wins over a cheaper competitor price. Stay competitive with ads, multi-buy, 2-packs, title, photo, and later human sourcing.

## Not this plan

- A manual price, ad, or promo edit on KK-0059 or any other listing outside the Brain auto paths.
- Interrupting the live KK-0059 $12.35 experiment before its label is bought and the existing judge runs.
- 1688 / Baestao auto-sourcing. Plan 19 stays a human paste plus landed math.
- Changing buyer shipping policy.
- Amazon or Walmart pods.
- Plan 63 Activity chrome, except a later note if under-$2 Approve rows would duplicate the new auto-raise.
- Changing the Orders-page profit SOT unless phase 1 proves the view is the only safe place to mark unlabeled eBay profit pending.
- A new Edge function.

## Locked decisions (owner 2026-12-16)

| Topic | Decision | Date |
|---|---|---|
| Hard bar | $2 minimum profit after conservative landed cost, fees, ads, and label. Below that, refuse the automatic write. | 2026-12-16 |
| Floor vs compete | The $2 floor wins. Stay as close as possible under the floor only by raising to it, then use ads, multi-buy, 2-packs, title, photo, or sourcing to stay competitive. | 2026-12-16 |
| Already under floor | After the new floor is live, the Brain raises those prices automatically inside the existing caps, one lever at a time, with undo and an experiment. | 2026-12-16 |
| Quiet after raise | Keep the floor price. Try ads down if ads eat profit, then multi-buy or 2-pack, then title or photo. Do not cut price through the floor. | 2026-12-16 |
| Landed CPI | Highest of product default CPI and active variant override CPI, using `order_line_cpi_usd`. Missing cost refuses. | 2026-12-16 |
| Label | Higher of the weight-tier estimate and that SKU’s paid-label average or last paid label when a paid label exists. Missing label refuses. | 2026-12-16 |
| Fees | Keep the plan 54 eBay model (13.25% + $0.40) plus the listing ad rate. The $2 bar absorbs the small gap versus one order’s actual FVF. | 2026-12-16 |
| Price rule | Under floor: raise toward the floor, step = min(10% of price, distance to floor). At or above floor and profit per unit under $2: hold price. Raise above the floor only with the existing sold-price evidence rule. Never lower because units are 0 or profit is thin. | 2026-12-16 |
| Score | eBay experiment windows and 90-day profit count a sale only after label cost is known. `complete` with label $0 stays pending. A keep cannot happen when labeled profit per unit is negative. | 2026-12-16 |
| Repair caps | Reuse plan 54 caps: price 3/day, nightly 3, max 10% move, one lever, 14-day lever churn, one open experiment per SKU. Frozen coins, do-not-list, and backorder stay refused. | 2026-12-16 |
| Unreachable floor | If a listing cannot clear $2 on the raise path, Activity records floor unreachable at current cost and label. Sourcing stays a later human plan 19 paste. | 2026-12-16 |
| Yogurt example | KK-0059 Yellow at $12.35, 10% ads, $3.29 landed, $5.97 label must fail the floor in the selftest. No manual listing write in this plan. | 2026-12-16 |
| Parallel | Up to 3 chats when PHASES Parallel allows; `solo` never shares. | 2026-12-16 |
| Surface | Edge shared floor/price/score files, `brain-safe-act`, `brain-ebay-pulse`, existing multi-buy / pack / seller-offer / fire-sale callers. No new tab. | 2026-12-16 |
| Host | Reuse `price_auto_apply` and `price_offer_optimize`. No new cron unless phase 1 finds the nightly picker cannot prefer under-floor raises. | 2026-12-16 |
| Migration | Prefer no schema. If phase 1 proves a view change is required, prefix `20270251` (free on 2026-12-16; last used `20270250`). | 2026-12-16 |

## Parallel chats

```text
OK:   Same Parallel letter, Depends met, different primary files (up to 3 chats)
NOT:  solo + anything; this plan beside plan 63 while both edit brain-ebay-pulse or brain-safe-act; fourth chat
```

See [`../../../parallel-chats.md`](../../../parallel-chats.md).

## Phase 1 findings (2026-12-16)

Depends plans 16, 25, 42, 45, 47, 53, 54, 58, 60 are Done. Plan 63 is Active with phases 3–6 Not started; current uncommitted plan 63 work is Activity UI, not `brain-ebay-pulse` / `brain-safe-act`. Shared-writer phases of this plan may proceed while plan 63 is not editing those files.

Active eBay products: 47. Conservative $2 floor (max of product and variant CPI, max of weight estimate and paid-label average, margin `max($2, 10% landed)`): 20 clear, 26 under, 1 refuse (KK-0039 missing unit cost). KK-0059 is under: price 1235, landed 3.29, paid label 5.97, floor 1520. Open live eBay price experiments include KK-0059, KK_0064, KK_0066, KK-0015, KK-0017B, KK-0031. Recent live automatic lowers: KK-0059 1299→1235, KK-0031 1499→1425, KK_0066 1299→1235, KK_0064 1099→1045, KK-0015 1499→1425, KK-0017B 2499→2375.

Callers of the plan 54/16 floor: `priceOfferOptimize.ts`, `brainPriceAct.ts`, `brainAdsOfferDraft.ts`, `brainSellerOffer.ts` / `brainSellerOfferPolicy.ts`, `brainQtyMultiBuyCore.ts`, `bundleListingCreateCore.ts`, `brainListingCreateDraft.ts`. Nightly pick lives in `priceOfferOptimizeNightly.ts` + `brain-ebay-pulse` `loadPriceOptimizeInput`. eBay window scoring uses `loadWindowOrders` + `finance_status` complete/estimated_no_ad_fee. Yogurt order `EBAY-19-15559-32899` is `complete` with `shippo_label_cost_cents` 0 and profit 557. Last 90 days: 2 of 16 settled rows have label $0. `v_ebay_order_profit` already has `shippo_label_cost_cents`; no view rewrite required. Applied schema_migrations last versions are 20261207*; repo file prefix `20270250` exists and `20270251` is free. Nightly picker can prefer under-floor raises without a new cron.

## How to execute

1. Planning is this folder. Status stays Not started until promote.
2. Promote: Status Active, Auto-chain on, Auto-run-gated off unless the owner later opens gated phases.
3. Chat slug: `Do KK brain/true-profit-floor phase N`. One phase per chat.
4. Gated phases 9–11 need owner go. They may deploy, dry-run, restore a smoke raise, and scoped-push. They do not spend, email, or push a customer.
5. Close marks this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md` Done (date) and sets Auto-chain off.
