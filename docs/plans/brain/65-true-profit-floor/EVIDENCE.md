# Plan 65 — evidence

## Local implementation (2026-12-16)

No `supabase db push`. No schema change. Prefix `20270251` unused.

| Check | Result |
|---|---|
| `scripts/brain/65-true-profit-floor-selftest.mjs` | 51 passed, 0 failed. KK-0059 Yellow $12.35 / 10% ads / $3.29 / $5.97 fails the floor. Cheap $1.91 / $4.85 stack cannot pass Yellow. |
| Plan 54 selftests | core 102/0; p4 75/0; p5 97/0 |
| Related floors | 16 p5–p8, 42, 53, 17 p2/p7, 45, 58 p3/p5, 58 qty nightly, 28 p6/p8 all exit 0 |
| Label-known scoring | Yogurt order `EBAY-19-15559-32899` is `complete` with `shippo_label_cost_cents` 0 and profit 557. Last 90 days: 2 of 16 settled-like rows have label $0. Loader maps those rows to `label_pending`. |
| Floor audit | [`FLOOR-AUDIT.md`](FLOOR-AUDIT.md): 47 active eBay SKUs, 20 clear, 26 under, 1 refuse (KK-0039 missing cost). KK-0059 price 1235, floor 1520. |

## Phase 9 — Apply + deploy (2026-12-16)

Owner go is this implementation pass. Backup: `backups/plan65-phase9-20261216-183413/`. No SQL applied.

| Check | Result |
|---|---|
| Function count before / after | 98 / 98 |
| brain-safe-act | v52 → v53, then v54 after the capped under-floor raise fix. `verify_jwt` false |
| brain-ebay-pulse | v60 → v61. `verify_jwt` false |
| Unauthenticated POST brain-ebay-pulse | 401 |
| Unauthenticated POST brain-safe-act | 401 |
| Unauthenticated `price_auto_apply` | 401 |
| Nightly dry-run `price_offer_optimize` | ok true; considered 105; eligible 12; skipped open_experiment 53, no_stock 23, protected_promo 3, lever_churn 1, floor_unreachable 5; written 0; would_write 0; failures none |
| Per-SKU dry-run under-floor raise | KK-0017 1399 → 1538, floor 1736, written false. KK-0045 999 → 1040, floor 1040, written false. KK-0059 refused `open_experiment` |
| Writes during dry-run | trials 20/20, champions 0/0, experiments 80/80, decisions 429/429, acts 129/129, eBay price fingerprint unchanged |

## Phase 10 — Live smoke (2026-12-16)

| Check | Result |
|---|---|
| Smoke SKU | KK-0045 Mini Croc Charms. Under floor, not DNL, not backorder, not a frozen coin, no open experiment. Dry-run first. |
| eBay price smoke (`is_test`) | Before 999. Write 1040, read_back true, other_channel_untouched true, trial `9c3f57d0-ac6e-49e2-ad8d-31db5c578c77`, experiment `90d1cd0e-adbd-4518-8f09-432c09516955`. DB `ebay_price_cents` 1040, `products.price` 9.99 |
| Restore | restore trial `cbe8b284-2c33-4d23-b78a-87ee3df64429`, restored true, read_back true. DB `ebay_price_cents` 999. Experiment cancelled |
| KK-0059 | 1235 cents before and after. Live price experiment still active |
| Frozen coins | KK-0067 1299, KK-0069 1299, Lucky Set 2299 unchanged |

## Phase 11 — Scoped push + close

| Check | Result |
|---|---|
| Worktree | Temp worktree off `origin/main`. Writers reconstructed without plan 63 hunks. Bundle files kept plan 65 floor changes only. |
| Push | `cdc07e5` on `origin/main`. No force. Plan 63 and plan 64 files were not pushed. |
| Status | README, top index, brain index, and roadmap are `Done (2026-12-16)`. Auto-chain off. |
| Selftests on the pushed tree | 65 selftest 51/0. Plan 54 core/p4/p5, 16 p5–p8, 42, 53, 17 p2/p7, 45, 58 p3/p5, 58 qty nightly, 28 p6/p8 exit 0. |


## 2026-12-29 Standard Envelope label rule (Justin approved)

When a listing's eBay fulfillment policy service is eBay Standard Envelope (US_eBayStandardEnvelope), the sale/offer is 1 unit, and the item weighs <= 3 oz (85.05 g), the outbound label estimate is the envelope rate: max($1.10, highest paid envelope label). Paid envelope labels = fulfillment_shipments with carrier "eBay Standard Delivery"; package paid labels (e.g. multi-coin USPS $5.87-$6.03) never raise it. Quantity > 1, non-envelope policies, unknown weight, and the site channel keep the Ground Advantage estimate.

- Policy source: public.brain_ebay_shipping_policy (migration 20270265), seeded from a read-only eBay API read: only KK-1055 and KK-1056 use policy 282992347012 "eBay Standard Envelope (Free)". _shared/brainEnvelopeLabel.ts refreshes it from eBay (read-only GETs) when the newest row is older than 20 h; on failure the cached rows stay, and a missing row means package.
- Code: brainPriceFloor.ts (envelopeLabelApplies, envelopeLabelUsd, optional 4th arg on conservativeLabelUsd, FloorInput fields), threaded through priceOfferOptimizeCore FloorArgs (site channel ignores it), loadConservativeFloor, brain-safe-act price preview/confirm and listing create drafts, seller offers, price/ads/Best Offer nightly, growth scan, listing diagnosis.
- Unchanged on purpose: multi-buy quantity discounts, bundle listing create, site fire-sale sensors/acts, Pulse under-$2 sensor (uses actual order profit, which the $0.78 backfill now makes known), trial math.
- KK-1056 at $11.99 / 5% ad / landed $2.66: label $4.85 -> $1.10; profit $1.89 -> $5.64 (about $5.96 with the actual $0.78 label); seller-offer hard floor $12.13 -> $7.54.
- Backfill: KK-1056 order EBAY-22-15598-56381 (12/28) label_cost_cents 0 -> 78 in fulfillment_shipments, noted as a manual backfill from the eBay email.
- Test: scripts/brain/standard-envelope-label-selftest.mjs.

