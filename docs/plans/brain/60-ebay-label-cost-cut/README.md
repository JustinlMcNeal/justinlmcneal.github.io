# KK Brain — eBay label cost cut

**Goal:** Stop paying ground-rate postage on very light orders. The Brain finds which eBay orders overpay for labels, proves the cheaper eligible service from rate quotes, shows the saving per SKU on the phone, and (capped, with undo) moves eligible listings to the cheaper shipping service. Every change is judged on settled profit.

**Done when:** `v_brain_label_cost` is live and a SELECT returns per-SKU label spend; the Tools section shows label spend vs net profit and the suggested service per SKU on a phone-width layout; `LABEL-FINDINGS.md` names which weight tiers are go / no-go from real rate quotes; any live shipping change is within the cap, logged with undo and tracked as a plan 45 experiment (or 0 changes with a recorded reason); no label was bought by the Brain; no do-not-list, backorder or frozen-coin SKU was touched. Every earlier PHASES row is Done.

**Status:** Done (2026-12-15)

**Auto-chain:** off

**Gated phases:** 5 (apply, deploy, evidence, capped live shipping-service change), 6 (runbook, scoped push + close)

**Auto-run-gated:** on

**Owner approval:** Approved by Justin 2026-12-15 (t208u/t209u): full run incl. gated phases and capped live eBay writes for this plan's purpose. Auto-chain on, Auto-run-gated on. Customer email/SMS/push and spending still need his go.

**Depends:** brain/37 Done (hard-stop in phase 1). Plans 25 and 47 Done.

**Batch order (t209u):** Waiting (after 37 Done). Plan 37 phase 6 releases this plan. Plan 60 phase 6 releases plan 61 (both touch brain-ebay-pulse and the Tools tab). UI mounts as a section in the existing Tools tab.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`DO-NOT-LIST.md`](../01-foundation/DO-NOT-LIST.md) · order profit [`../47-ebay-order-finance-sync/`](../47-ebay-order-finance-sync/) · price/ads [`../54-price-ads-offer-optimizer/`](../54-price-ads-offer-optimizer/) · experiments [`../45-experiment-review/`](../45-experiment-review/)

## Why (data, read-only query 2026-12-15)

| Fact | Number |
|---|---|
| eBay orders in `v_ebay_order_profit` | 88 |
| Labels paid (Shippo/eBay) | 86 labels, $495.85 total, avg $5.77 |
| Net profit on those orders (after fees, ads, product cost, label) | $132.40 |
| Label spend vs net profit | 3.7 times |
| Avg buyer subtotal per order | $13.65 |
| Orders with net profit <= 0 | 17 |
| Services paid | USPS Ground Advantage 63 orders avg $5.93; eBay-labelled Ground Advantage 5 avg $5.56; eBay Standard 5 avg $4.90; USPSFirstClass 4 avg $5.84; USPSParcel 4 avg $5.34 |
| Cheaper label already paid | 2 orders of KK-0067 (38 g) with an eBay label at $1.07 (frozen coin: comparison only, never written) |
| Light eBay orders | 26 of 79 labeled orders were for products <= 85 g that are still listable, label total $141.09, avg $5.43 |
| Light active listings | 29 of 47 listable active eBay products weigh <= 85 g |
| Package weight recorded | 0 of 86 shipments have `package_weight_g_final` |
| Label cost trend | avg label $5.58 (Jul 2026) to $6.69 (Nov 2026) |

If the 26 light orders had cost $1.07, the label bill would have been $113 lower, against $132.40 total net profit. That is an upper bound until phase 1 confirms eligibility with real rate quotes; any tier without a confirmed cheaper service is no-go.

## Not covered by Done plans

Plans 47 and 25 count the label cost as a profit input. Plan 54 tunes price, ads and Best Offer. Plan 36 covers books. None looks at which postage service is bought per weight tier or writes a shipping service to a listing.

## Locks

- Rate quotes only; the Brain never buys a label, and the Tools section has no Buy button.
- No listing change for do-not-list SKUs, backorder or hack-order SKUs, or frozen coins KK-0067, KK-0069 and the Lucky Set.
- Buyer-facing price does not change in this plan; a change that would raise what the buyer pays is a no-go.
- Live eBay shipping-service writes: max 3 per day, 10 total, undo kept, plan 45 experiment per change, restore losers.
- New view: security_invoker, revoke PUBLIC/anon, GRANT SELECT admin/service_role. Migrations `20270245*` (free on 2026-12-15; last used is `20270244`).
- No new cron. UI is a section in the existing Tools tab; no new tab.


## Phase 1 findings

2026-12-15: see [LABEL-FINDINGS.md](LABEL-FINDINGS.md). Today: 88 orders, 86 labels $495.85, net $132.40; light (<= 85 g) listable labels 22 / $127.11. Ground Advantage is already the cheapest parcel service, so 86-210 g tiers and non-flat light items are no-go. Only cut: eBay Standard Envelope ($1.07 paid on KK-0067) for flat (<= 1/4 in), <= 85 g, <= $20 SKUs, go only for SKUs confirmed flat (likely KK-0018, KK-0019, KK-0032, KK-0015). Shippo live quotes not run (key is server-side only); evidence is paid labels.
