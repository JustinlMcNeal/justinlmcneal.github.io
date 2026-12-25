# Plans roadmap

Cross-domain priority order for KK. Plan folders live under `docs/plans/<domain>/`. Index: [`README.md`](README.md).

| # | Domain | Plan | Status | Notes |
|---|---|---|---|---|
| 1 | ebay | [`01-bundles`](ebay/01-bundles/) | Done (2026-12-05) | Dedicated 2-packs + tighten buy-2; lift multi-item share / profit per sale |
| 2 | brain | [`01-foundation`](brain/01-foundation/) | Done (2026-12-05) | KK Brain vision/locks/architecture/SKU score/marketing context → Pulse handoff (docs only) |
| 2b | brain | [`01b-dispatch-bridge`](brain/01b-dispatch-bridge/) | Done (2026-12-05) | Cursor ↔ Smojo webhook bridge so Auto can dispatch KK Crew |
| 3 | brain | [`02-ebay-pulse`](brain/02-ebay-pulse/) | Parked (email) | eBay/Brain Pulse v1 — deployed; admin preview verified; email delivery waits for web-app notifications (owner decision 2026-12-05) |
| 4 | brain | [`03-notifications`](brain/03-notifications/) | Done (2026-12-06) | Admin bell for daily Pulse items (replaces parked email). First 7 AM ET cron run and signed-in bell check verified 2026-12-06 |
| 5 | brain | [`04-safe-acts`](brain/04-safe-acts/) | Done (2026-12-07) | Approve lower-only eBay qty fixes from the bell (audit + undo + cap). Live smoke passed on KK-0002-GREEN (applied lower + applied undo, both logged); evidence in EVIDENCE.md |
| 6 | brain | [`05-decision-log`](brain/05-decision-log/) | Done (2026-12-07) | One decision log for every proposal, act and experiment |
| 7 | brain | [`06-sku-score`](brain/06-sku-score/) | Done (2026-12-07) | Overall + per-platform SKU scores |
| 8 | brain | [`07-learning-loop`](brain/07-learning-loop/) | Done (2026-12-07) | One-lever experiments, keep / revert / inconclusive |
| 9 | brain | [`08-revive-workflow`](brain/08-revive-workflow/) | Done (2026-12-07) | Revive checklist state machine, propose-end |
| 10 | brain | [`09-trust-and-seatbelts`](brain/09-trust-and-seatbelts/) | Done (2026-12-07) | Kill switch, caps, health, usage governor, security audit (before any new write acts) |
| 11 | brain | [10-brain-page](brain/10-brain-page/) | Done (2026-12-08) | Admin Brain page |
| 12 | brain | [`11-push-and-chat`](brain/11-push-and-chat/) | Done (2026-12-08) | Push + in-app chat; settles email and parked plan 02 |
| 13 | brain | [`12-support-drafts`](brain/12-support-drafts/) | Done (2026-12-08) | Buyer-message drafts + approval queue |
| 14 | brain | [`13-restock-parcel`](brain/13-restock-parcel/) | Done (2026-12-08) | Days-of-cover restock + parcel generator |
| 15 | brain | [`14-listing-acts`](brain/14-listing-acts/) | Done (2026-12-08) | Approved title / description / image changes |
| 16 | brain | [`15-bundles-engine`](brain/15-bundles-engine/) | Done (2026-12-09) | Bundle detection + approved push |
| 17 | brain | [`16-pricing-ads-acts`](brain/16-pricing-ads-acts/) | Done (2026-12-09) | Ads, Best Offer, price inside floors |
| 18 | brain | [`17-site-pod`](brain/17-site-pod/) | Done (2026-12-09) | KK site sensors, fire sale, backorder, CTA rotation |
| 19 | brain | [`18-advisor`](brain/18-advisor/) | Done (2026-12-09) | Weekly Advisor |
| 20 | brain | [`19-new-item-sourcing`](brain/19-new-item-sourcing/) | Done (2026-12-09) | Trial-SKU sourcing pipeline |
| 21 | brain | [`20-brain-1-0-close`](brain/20-brain-1-0-close/) | Active | **Brain 1.0** acceptance (eBay + site) |
| 22 | brain | [`21-amazon-pod`](brain/21-amazon-pod/) | Not started | Amazon pod, gated ~$150/mo profit |
| 23 | brain | [`22-social-creative-pod`](brain/22-social-creative-pod/) | Not started | Creative + social, gated ~$200/mo profit |
| 24 | brain | [`23-tiktok-shop`](brain/23-tiktok-shop/) | Not started | TikTok Shop after Amazon is stable |
| 25 | brain | [`24-brain-complete`](brain/24-brain-complete/) | Not started | **Brain 2.0** — all channels accepted |
| 26 | brain | [`25-profit-sot-audit`](brain/25-profit-sot-audit/) | Done (2026-12-09) | Audit the Orders-page profit number, drift check, gate tracker feed |
| 27 | brain | [`26-analytics-views`](brain/26-analytics-views/) | Done (2026-12-14) | One cheap SQL data layer for sensors, scores and the Brain page |
| 28 | brain | [`27-policy-guard`](brain/27-policy-guard/) | Done (2026-12-10) | Policy packs as data; policy_warning runs before every write |
| 29 | brain | [`28-listing-creation-pipeline`](brain/28-listing-creation-pipeline/) | Done (2026-12-13) | List-everywhere drafts from an admin product |
| 30 | brain | [`29-image-pipeline`](brain/29-image-pipeline/) | Done (2026-12-13) | Improved photos with before/after approval and undo (creative decision) |
| 31 | brain | [`30-restock-raise-acts`](brain/30-restock-raise-acts/) | Done (2026-12-13) | Confirmed raise of eBay qty after parcels arrive |
| 32 | brain | [`31-parcel-automation`](brain/31-parcel-automation/) | Done (2026-12-14) | Inbound tracking, door-time estimates, receiving checklist, Baestao decision |
| 33 | brain | [`32-seasonal-engine`](brain/32-seasonal-engine/) | Done (2026-12-14) | Season calendar, themed parcels, seasonal tilt |
| 34 | brain | [`33-market-intel`](brain/33-market-intel/) | Done (2026-12-14) | Approved-source comps and demand signals (ban-risk safe) |
| 35 | brain | [`34-cta-ab-rotation`](brain/34-cta-ab-rotation/) | Done (2026-12-15) | Packing-insert and 15% QR offer experiments |
| 36 | brain | [`35-reviews-and-ugc`](brain/35-reviews-and-ugc/) | Done (2026-12-15) | Review timing, sentiment into scores, quality pings |
| 37 | brain | [`36-books-and-tax`](brain/36-books-and-tax/) | Done (2026-12-15) | Mileage prompts, tax export, true P&L (read-only) |
| 38 | brain | [`37-cashflow-forecast`](brain/37-cashflow-forecast/) | Done (2026-12-15) | Cash runway and "can we afford it" answers |
| 39 | brain | [`38-crew-bots-and-mobile`](brain/38-crew-bots-and-mobile/) | Done (2026-12-10) | Real KK Crew departments, phone-first approvals, away mode |
| 40 | brain | [`39-brain-evals`](brain/39-brain-evals/) | Done (2026-12-14) | Golden cases, decision-quality score, pre-flight for new acts |
| 41 | brain | [`40-brain-end-game`](brain/40-brain-end-game/) | Not started | **Brain complete**: the whole end game accepted |
| 42 | brain | [`41-crew-specialist-bots`](brain/41-crew-specialist-bots/) | Backlog (Parked 2026-12-10) | KK Support under Smojo + Crew org chart; listing agent is plan 66 |
| 43 | brain | [`42-seller-initiated-offers`](brain/42-seller-initiated-offers/) | Done (2026-12-13) | eBay Negotiation: send offers to interested buyers (confirm + auto; 2-hour tick) |
| 44 | brain | [`43-sku-score-accuracy`](brain/43-sku-score-accuracy/) | Done (2026-12-14) | More accurate nightly SKU scores: allocated profit, site score, overall weights |
| 45 | brain | [`44-traffic-impressions`](brain/44-traffic-impressions/) | Done (2026-12-15) | First-party site traffic, eBay impressions, and score use after counts exist |
| 46 | brain | [`45-experiment-review`](brain/45-experiment-review/) | Done (2026-12-14) | More accurate daily experiment review, matching proposal apply, visible results, and a morning note |
| 47 | brain | [`47-ebay-order-finance-sync`](brain/47-ebay-order-finance-sync/) | Done (2026-12-13) | Keep eBay order and finance sync separate, run finance after orders, and settle labels and later order changes |
| 48 | brain | [`48-sale-channel-qty-sync`](brain/48-sale-channel-qty-sync/) | Done (2026-12-13) | Automatic quantity sync: sale/cancel/drift pushes current sellable stock, lowers first, capped auto-raise, no Confirm |
| 49 | brain | [`49-listing-text-optimizer`](brain/49-listing-text-optimizer/) | Done (2026-12-13) | Rewrite eBay titles and descriptions from sales data, apply without Confirm, judge on profit, and retry a later version against the winner |
| 50 | brain | [`50-revive-relist`](brain/50-revive-relist/) | Done (2026-12-14) | Start the next listing fix for a quiet SKU, count a try only after it ran, and propose an end only after applied tries fail |
| 51 | brain | [`51-listing-photo-optimizer`](brain/51-listing-photo-optimizer/) | Done (2026-12-14) | Change one eBay photo for profit, store WebP, copy that change onto the same KK site product, and leave site-only photos alone while that channel is off |
| 52 | brain | [`52-listing-create-after-receive`](brain/52-listing-create-after-receive/) | Done (2026-12-13) | After receive, create a listing only when that channel has none, publish a complete draft, and leave an already listed SKU on quantity sync |
| 53 | brain | [`53-bundle-listing-create`](brain/53-bundle-listing-create/) | Done (2026-12-14) | Create a pack listing when the team marks it or the profit check says it is worth selling, and leave a weak pack for revive |
| 54 | brain | [`54-price-ads-offer-optimizer`](brain/54-price-ads-offer-optimizer/) | Done (2026-12-13) | Change one price, ad rate, or Best Offer setting from that channel's sales and profit, keep channel prices separate, and later try a new value against the winner |
| 55 | brain | [`55-walmart-pod`](brain/55-walmart-pod/) | Backlog (Parked 2026-12-14) | Small Walmart pod after Amazon; ~$1k GS1/capital gate; lower-only qty smoke |
| 56 | brain | [`56-brain-activity-log`](brain/56-brain-activity-log/) | Done (2026-12-14) | Activity + Tools; inline Approve/Deny; hold clarity; photo thumbs; soft-refresh 30s |
| 57 | brain | [`57-scores-tab-upgrade`](brain/57-scores-tab-upgrade/) | Done (2026-12-14) | Performance tab + 30s soft-refresh; chart/markers/Approve |
| 58 | brain | [`58-autonomous-revive-qty-promos`](brain/58-autonomous-revive-qty-promos/) | Done | Autonomous revive via optimizers, one revive bell item per SKU, auto eBay qty lower, multi-buy when floor clears, one promo source + automatic fire sales |
| 59 | brain | [`59-site-marketing-campaigns`](brain/59-site-marketing-campaigns/) | Backlog (Not started) | KK site marketing campaigns: goal + window + tactics (fire sale, consented SMS, banner, coupon), lift vs baseline, consent gaps, owner go per send |
| 60 | brain | [`60-ebay-label-cost-cut`](brain/60-ebay-label-cost-cut/) | Done (2026-12-15) | Cut eBay label cost: Shippo rate quotes per weight tier, cheaper-service picker, capped shipping-service changes with undo. Label spend is 3.7x net profit on 88 orders |
| 61 | brain | [`61-ebay-visibility-triage`](brain/61-ebay-visibility-triage/) | Done (2026-12-15) | Triage why 24 of 46 eBay listings get under 50 impressions (13,924 impressions, 54 views in 30 days): lost-click queue, cause and owner, official-API rank probe, capped category/specifics fixes |
| 62 | brain | [`62-photo-impact-hero-first`](brain/62-photo-impact-hero-first/) | Done (2026-12-15) | Hero-first photo impact on plan 51: CTR/thin pick, reorder→crop→brighten, unused-real coverage, no 14d rest after brighten-only |
| 63 | brain | [`63-activity-choices`](brain/63-activity-choices/) | Done (2026-12-16) | Activity stays fully visible; leftover auto-job notes become happened events; remaining suggestions get Approve/Deny, conservative hold fill, 14-day Deny snooze |
| 64 | brain | [`64-family-listing-learning`](brain/64-family-listing-learning/) | Done (2026-12-20) | Same-type listings receive a proven change under a harm watch (amended 2026-12-20) |
| 65 | brain | [`65-true-profit-floor`](brain/65-true-profit-floor/) | Done (2026-12-16) | Hard $2 floor on conservative landed cost, fees, ads, and label; auto-raise under-floor listings inside caps; never cut price because profit is thin |
| 66 | brain | [`66-listing-diagnosis-agent`](brain/66-listing-diagnosis-agent/) | Done (2026-12-20) | Daily listing diagnosis in funnel order; KK Listings reviews; existing optimizers write only the named lever |
| 67 | brain | [`67-data-based-experiment-stops`](brain/67-data-based-experiment-stops/) | Done (2026-12-20) | End experiments on data instead of days; comparison group; +30% keep bar; visibility first for quiet listings |
| 68 | brain | [`68-listing-photo-coverage`](brain/68-listing-photo-coverage/) | Done (2026-12-20) | Required shots per product type; Needs image items with item-specific prompts; uploaded photos added as a fix, not an experiment |
| 69 | brain | [`69-post-sale-label-marketing`](brain/69-post-sale-label-marketing/) | Backlog (Not started) | Post-sale QR label funnel audit and tracking, simple Marketing admin page, one profit-checked offer or label test, review import go/no-go |
| 70 | brain | [`70-smart-ctr-and-nonblocking-multibuy`](brain/70-smart-ctr-and-nonblocking-multibuy/) | Done (2026-12-21) | Search-CTR benchmark (category else store, floored), CTR exhaustion cap, multi-buy as hygiene that never holds the experiment slot |
| 71 | brain | [`71-ebay-market-comps`](brain/71-ebay-market-comps/) | Done (2026-12-22) | Active competition comps (Browse API) + cached capped sold comps, evidence-only in diagnosis; $0, no scraping |
| 72 | brain | [`72-winner-cloning-and-impression-growth`](brain/72-winner-cloning-and-impression-growth/) | Done (2026-12-22) | Winner clone proposals (plan 64 siblings / category), Recommended item specifics, winner-only ad boosts, offer context from plan 71; proposals first, live writes gated |
| 73 | brain | [`73-crew-parcel-draft-and-incoming`](brain/73-crew-parcel-draft-and-incoming/) | Not started | Crew drafts inside Plan Next Parcel, inbound counts as cover, ¥ quote box for missing prices, Incoming tab with tracking / ETA / provisional cost; 1688 deferred |
| 74 | web | [`01-seo-search-console`](web/01-seo-search-console/) | Draft | Pre-rendered product + collection pages, JSON-LD, generated sitemap/robots/Merchant feed via GitHub Actions; legacy URLs kept; $0; live launch gated |

## Active now

- [`06-sku-score`](brain/06-sku-score/) is Done (2026-12-07) (Auto-chain off; nightly cron `brain-sku-score-nightly` live). `03-notifications` (Done 2026-12-06), `04-safe-acts` (Done 2026-12-07), and `05-decision-log` (Done 2026-12-07) are complete (`02-ebay-pulse` stays Parked). Full start-to-finish map: [brain/ENDGAME.md](brain/ENDGAME.md).

## Later (not folders yet)

- brain: inbound Best Offer + seller counter-offers (follow-on after [`42-seller-initiated-offers`](brain/42-seller-initiated-offers/); plan 46 folder, not written yet)
- brain: plan 47 [`47-ebay-order-finance-sync`](brain/47-ebay-order-finance-sync/) is Done (2026-12-13; Auto-chain off). Plan 46 stays reserved for inbound Best Offer.
- brain: plan 48 [`48-sale-channel-qty-sync`](brain/48-sale-channel-qty-sync/) is Done (2026-12-13; Auto-chain off).
- brain: plan 49 [`49-listing-text-optimizer`](brain/49-listing-text-optimizer/) is written and Active (auto-chain on, 8 phases).
- brain: plan 50 [`50-revive-relist`](brain/50-revive-relist/) is Done (2026-12-14), 6 phases.
- brain: plan 51 [`51-listing-photo-optimizer`](brain/51-listing-photo-optimizer/) is Done (2026-12-14), 6 phases.
- brain: plan 62 [`62-photo-impact-hero-first`](brain/62-photo-impact-hero-first/) is Done (2026-12-15) (follow-on to 51; CTR/thin pick, hero-first edits).
- brain: plan 63 [`63-activity-choices`](brain/63-activity-choices/) is Done (2026-12-16) (Activity transparency + Approve/Deny, 14-day Deny snooze, hold autofill; auto-chain off).
- brain: plan 64 [`64-family-listing-learning`](brain/64-family-listing-learning/) is Done (2026-12-20; resumed after plan 67 closed). Amended: proven changes apply to same-type listings under a harm watch; no 200-impression teaching floor.
- brain: plan 65 [`65-true-profit-floor`](brain/65-true-profit-floor/) is Done (2026-12-16) (hard $2 floor, conservative costs, auto-raise under-floor listings, label-known scoring).
- brain: plan 66 [`66-listing-diagnosis-agent`](brain/66-listing-diagnosis-agent/) is Done (2026-12-20; Auto-chain off; closed by phase 28 scoped push). Interview locked 2026-12-16. Plans 67 and 64 are Done. Plan 41 later creates only KK Support.
- brain: plan 67 [`67-data-based-experiment-stops`](brain/67-data-based-experiment-stops/) is Done (2026-12-20). Data-based stops, comparison group, +30% keep bar, visibility-first start gate; plan 64 resumed Active.
- brain: plan 68 [`68-listing-photo-coverage`](brain/68-listing-photo-coverage/) is Done (2026-12-20). Live add/undo proven on `KK_0066`; `photo_coverage_ebay` armed true; 6 generic image-prompt rules retired.
- brain: plan 69 [`69-post-sale-label-marketing`](brain/69-post-sale-label-marketing/) is Backlog (Not started). Drafted 2026-12-20 from the owner's brainstorm; promote when marketing becomes relevant. Reuses plan 34's test engine; plan 59 campaigns later mount on its Marketing page.
- brain: plan 70 [`70-smart-ctr-and-nonblocking-multibuy`](brain/70-smart-ctr-and-nonblocking-multibuy/) is Done (2026-12-21). Search-CTR benchmark live (rules v2, `priority_score` queue); multi-buy is store hygiene; 2 open `multi_buy` experiments cancelled, promotions kept. Ops: [`listing-ctr-benchmark.md`](../ops/listing-ctr-benchmark.md).
- brain: plan 52 [`52-listing-create-after-receive`](brain/52-listing-create-after-receive/) is Done (2026-12-13; Auto-chain off).
- brain: plan 53 [`53-bundle-listing-create`](brain/53-bundle-listing-create/) is Done (2026-12-14).
- brain: plan 54 [`54-price-ads-offer-optimizer`](brain/54-price-ads-offer-optimizer/) is Done (2026-12-13; Auto-chain off).
- ebay: ad-rate revert / winter hat rates (ops follow-up from growth plan)
- ebay: catalog growth / Terapeak parcel items
- amazon: pause remains in [`../ops/amazon-sp-api-pause.md`](../ops/amazon-sp-api-pause.md) until ~$150 combined fiscal gate
- social/creative: Higgsfield-class (or better) after ~$200 gate
- web/ops: **expenses page rework** (categories, receipt photo, optional Plaid/DCCU, mileage prompts) — separate from Brain
- inventory / web: open when a milestone needs PHASES

## Context (not roadmap rows)

- Historical eBay ops narrative: [`../ops/ebay-growth-plan.md`](../ops/ebay-growth-plan.md) — bundles execution was [`ebay/01-bundles`](ebay/01-bundles/).
- Brain foundation (done): [`brain/01-foundation/`](brain/01-foundation/) · handoff [`brain/01-foundation/HANDOFF.md`](brain/01-foundation/HANDOFF.md).
