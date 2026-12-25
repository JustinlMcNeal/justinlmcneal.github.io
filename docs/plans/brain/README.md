# Brain plans

Cross-channel “KK Brain” — automation foundation, channel pods, fiscal gates, SKU scoring, and ops dashboards. Not tied to a single marketplace.

Top index: [`../README.md`](../README.md). Roadmap: [`../roadmap.md`](../roadmap.md). **Start-to-finish map: [`ENDGAME.md`](ENDGAME.md)** (what "100% done" means, autonomy levels, dependencies, owner decisions). **UI/org inspiration for plans 07+: [`INSPIRATION.md`](INSPIRATION.md)** (soft notes; images in [`inspiration/`](inspiration/)).

New plans ship with `Auto-chain: off`. Flip a plan to `on` only when you promote it, or `next.ps1 -Send` will dispatch its phase 1.

| Path | Status | What |
|---|---|---|
| [`01-foundation/`](01-foundation/) | Done (2026-12-05) | Vision, locks, architecture, scoring/revive, marketing context, Pulse handoff — **docs only** · [`HANDOFF.md`](01-foundation/HANDOFF.md) |
| [`01b-dispatch-bridge/`](01b-dispatch-bridge/) | Done (2026-12-05) | Cursor ↔ **Smojo** webhook bridge (KK Crew) · [`SETUP.md`](01b-dispatch-bridge/SETUP.md) · [`SMOKE.md`](01b-dispatch-bridge/SMOKE.md) |
| [`02-ebay-pulse/`](02-ebay-pulse/) | Parked (email) | eBay/Brain Pulse v1 — [`RUNBOOK.md`](02-ebay-pulse/RUNBOOK.md) · `brain-ebay-pulse` deployed; preview verified; delivery waits for web-app notifications |
| [`03-notifications/`](03-notifications/) | Done (2026-12-06) | Web-app notifications (admin bell) for Pulse items · [`EVIDENCE.md`](03-notifications/EVIDENCE.md) · 7 AM ET cron + signed-in bell check verified |
| [`04-safe-acts/`](04-safe-acts/) | Done (2026-12-07) | Safe acts from the bell: lower-only eBay qty sync with Confirm, audit log, Undo, 10/day cap · live smoke passed · [`EVIDENCE.md`](04-safe-acts/EVIDENCE.md) |
| [`05-decision-log/`](05-decision-log/) | Done (2026-12-07) | One decision log for every proposal, act and experiment |
| [`06-sku-score/`](06-sku-score/) | Done (2026-12-07) | Overall + per-platform SKU scores, nightly |
| [`07-learning-loop/`](07-learning-loop/) | Done (2026-12-07) | One-lever experiments: keep / revert / inconclusive |
| [`08-revive-workflow/`](08-revive-workflow/) | Done (2026-12-07) | Revive checklist state machine, propose-end package |
| [`09-trust-and-seatbelts/`](09-trust-and-seatbelts/) | Done (2026-12-07) | Kill switch, caps config, health monitor, usage governor, security audit |
| [10-brain-page/](10-brain-page/) | Done (2026-12-08) | Admin Brain page (decisions, scores, experiments, acts, gates) |
| [`11-push-and-chat/`](11-push-and-chat/) | Done (2026-12-08) | Push alerts + in-app Brain chat; settles email and parked plan 02 |
| [`12-support-drafts/`](12-support-drafts/) | Done (2026-12-08) | Buyer-message drafts + approval queue |
| [`13-restock-parcel/`](13-restock-parcel/) | Done (2026-12-08) | Days-of-cover restock + parcel order generator (8.5 kg cap) |
| [`14-listing-acts/`](14-listing-acts/) | Done (2026-12-08) | Approved title / description / image changes |
| [`15-bundles-engine/`](15-bundles-engine/) | Done (2026-12-09) | Bundle detection + approved push |
| [`16-pricing-ads-acts/`](16-pricing-ads-acts/) | Done (2026-12-09) | Ads, Best Offer, price inside floors (trust milestone) |
| [`17-site-pod/`](17-site-pod/) | Done (2026-12-09) | KK site sensors, fire sale, backorder, CTA rotation |
| [`18-advisor/`](18-advisor/) | Done (2026-12-09) | Weekly Advisor digest |
| [`19-new-item-sourcing/`](19-new-item-sourcing/) | Done (2026-12-09) | Trial-SKU sourcing pipeline, Baestao decision |
| [`20-brain-1-0-close/`](20-brain-1-0-close/) | Active | **Brain 1.0** acceptance (eBay + site) |
| [`21-amazon-pod/`](21-amazon-pod/) | Not started | Amazon on the Brain — gated at ~$150/mo profit |
| [`22-social-creative-pod/`](22-social-creative-pod/) | Not started | Creative + social to site — gated at ~$200/mo profit |
| [`23-tiktok-shop/`](23-tiktok-shop/) | Not started | TikTok Shop after Amazon is stable |
| [`24-brain-complete/`](24-brain-complete/) | Not started | **Brain 2.0** — all channels accepted (not the final close) |
| [`25-profit-sot-audit/`](25-profit-sot-audit/) | Done (2026-12-09) | Audit the Orders-page profit number, drift check, gate tracker feed |
| [`26-analytics-views/`](26-analytics-views/) | Done (2026-12-14) | One cheap SQL data layer for sensors, scores and the Brain page |
| [`27-policy-guard/`](27-policy-guard/) | Done (2026-12-10) | Policy packs as data; policy_warning runs before every write |
| [`28-listing-creation-pipeline/`](28-listing-creation-pipeline/) | Done (2026-12-13) | List-everywhere drafts from an admin product |
| [`29-image-pipeline/`](29-image-pipeline/) | Done (2026-12-13) | Improved photos with before/after approval and undo (creative decision) |
| [`30-restock-raise-acts/`](30-restock-raise-acts/) | Done (2026-12-13) | Confirmed raise of eBay qty after parcels arrive |
| [`31-parcel-automation/`](31-parcel-automation/) | Done (2026-12-14) | Inbound tracking, door-time estimates, receiving checklist, Baestao decision |
| [`32-seasonal-engine/`](32-seasonal-engine/) | Done (2026-12-14) | Season calendar, themed parcels, seasonal tilt |
| [`33-market-intel/`](33-market-intel/) | Done (2026-12-14) | Approved-source comps and demand signals (ban-risk safe) |
| [`34-cta-ab-rotation/`](34-cta-ab-rotation/) | Done (2026-12-15) | Packing-insert and 15% QR offer experiments |
| [`35-reviews-and-ugc/`](35-reviews-and-ugc/) | Done (2026-12-15) | Review timing, sentiment into scores, quality pings |
| [`36-books-and-tax/`](36-books-and-tax/) | Done (2026-12-15) | Mileage prompts, tax export, true P&L (read-only) |
| [`37-cashflow-forecast/`](37-cashflow-forecast/) | Done (2026-12-15) | Cash runway and "can we afford it" answers |
| [`38-crew-bots-and-mobile/`](38-crew-bots-and-mobile/) | Done (2026-12-10) | Real KK Crew departments, phone-first approvals, away mode |
| [`39-brain-evals/`](39-brain-evals/) | Done (2026-12-14) | Golden cases, decision-quality score, pre-flight for new acts |
| [`40-brain-end-game/`](40-brain-end-game/) | Not started | **Brain complete**: the whole end game accepted |
| [`41-crew-specialist-bots/`](41-crew-specialist-bots/) | Backlog (Parked 2026-12-10) | KK Support under Smojo + Crew org chart; listing agent is plan 66 |
| [`42-seller-initiated-offers/`](42-seller-initiated-offers/) | Done (2026-12-13) | eBay Negotiation API: send offers to interested buyers (confirm + auto) |
| [`43-sku-score-accuracy/`](43-sku-score-accuracy/) | Done (2026-12-14) | More accurate nightly SKU scores: allocated profit, site score, overall weights |
| [`44-traffic-impressions/`](44-traffic-impressions/) | Done (2026-12-15) | First-party site traffic, eBay impressions, and score use after counts exist |
| [`45-experiment-review/`](45-experiment-review/) | Done (2026-12-14) | More accurate daily experiment review, matching proposal apply, visible results, and a morning note |
| [`47-ebay-order-finance-sync/`](47-ebay-order-finance-sync/) | Done (2026-12-13) | Keep eBay order and finance sync separate, run finance after orders, and settle labels and later order changes |
| [`48-sale-channel-qty-sync/`](48-sale-channel-qty-sync/) | Done (2026-12-13) | Automatic quantity sync: sale/cancel/drift pushes current sellable stock, lowers first, capped auto-raise, no Confirm |
| [`49-listing-text-optimizer/`](49-listing-text-optimizer/) | Done (2026-12-13) | Rewrite eBay titles and descriptions from sales data, apply without Confirm, judge on profit, and retry a later version against the winner |
| [`50-revive-relist/`](50-revive-relist/) | Done (2026-12-14) | Start the next listing fix for a quiet SKU, count a try only after it ran, and propose an end only after applied tries fail |
| [`51-listing-photo-optimizer/`](51-listing-photo-optimizer/) | Done (2026-12-14) | Change one eBay photo for profit, store WebP, copy that change onto the same KK site product, and leave site-only photos alone while that channel is off |
| [`52-listing-create-after-receive/`](52-listing-create-after-receive/) | Done (2026-12-13) | After receive, create a listing only when that channel has none, publish a complete draft, and leave an already listed SKU on quantity sync |
| [`53-bundle-listing-create/`](53-bundle-listing-create/) | Done (2026-12-14) | Create a pack listing when the team marks it or the profit check says it is worth selling, and leave a weak pack for revive |
| [`54-price-ads-offer-optimizer/`](54-price-ads-offer-optimizer/) | Done (2026-12-13) | Change one price, ad rate, or Best Offer setting from that channel's sales and profit, keep channel prices separate, and later try a new value against the winner |
| [`55-walmart-pod/`](55-walmart-pod/) | Backlog (Parked 2026-12-14) | Small Walmart Marketplace pod after Amazon: GS1/~$1k capital gate, seller API, lower-only qty (≤10 SKU smoke) |
| [`56-brain-activity-log/`](56-brain-activity-log/) | Done (2026-12-14) | Activity + Tools; expand/SKU links; inline Approve/Deny; hold clarity; photo thumbs; soft-refresh 30s |
| [`57-scores-tab-upgrade/`](57-scores-tab-upgrade/) | Done (2026-12-14) | Performance tab: dense rows, proposals+Approve, multi-metric chart, experiment-end rescore |
| [`58-autonomous-revive-qty-promos/`](58-autonomous-revive-qty-promos/) | Done | Autonomous revive via optimizers, one revive bell item per SKU, auto eBay qty lower, multi-buy when floor clears, one promo source + automatic fire sales |
| [`59-site-marketing-campaigns/`](59-site-marketing-campaigns/) | Backlog (Not started) | KK site marketing campaigns: goal + window + tactics (fire sale, consented SMS, banner, coupon), lift vs baseline, consent gaps, owner go per send |
| [`60-ebay-label-cost-cut/`](60-ebay-label-cost-cut/) | Done (2026-12-15) | Cut eBay label cost: Shippo rate quotes per weight tier, cheaper-service picker, capped shipping-service changes with undo. Label spend is 3.7x net profit on 88 orders |
| [`61-ebay-visibility-triage/`](61-ebay-visibility-triage/) | Done (2026-12-15) | Triage why 24 of 46 eBay listings get under 50 impressions (13,924 impressions, 54 views in 30 days): lost-click queue, cause and owner, official-API rank probe, capped category/specifics fixes |
| [`62-photo-impact-hero-first/`](62-photo-impact-hero-first/) | Done (2026-12-15) | Hero-first photo impact on plan 51: CTR/thin pick, reorder→crop→brighten, unused-real coverage, no 14d rest after brighten-only |
| [`63-activity-choices/`](63-activity-choices/) | Done (2026-12-16) | Activity stays fully visible; leftover auto-job notes become happened events; remaining suggestions get Approve/Deny, conservative hold fill, 14-day Deny snooze |
| [`64-family-listing-learning/`](64-family-listing-learning/) | Done (2026-12-20) | Same-type listings receive a proven change under a harm watch (amended 2026-12-20) |
| [`65-true-profit-floor/`](65-true-profit-floor/) | Done (2026-12-16) | Hard $2 floor on conservative landed cost, fees, ads, and label; auto-raise under-floor listings inside caps; never cut price because profit is thin |
| [`66-listing-diagnosis-agent/`](66-listing-diagnosis-agent/) | Done (2026-12-20) | Daily listing diagnosis in funnel order, KK Listings review, existing optimizers write only the named lever |
| [`67-data-based-experiment-stops/`](67-data-based-experiment-stops/) | Done (2026-12-20) | End experiments on data (40 clicks / 200 views / 14 days of impressions, 7-day min, 30-day cap), judge against similar unchanged listings, keep at +30%, visibility first for quiet listings |
| [`68-listing-photo-coverage/`](68-listing-photo-coverage/) | Done (2026-12-20) | Required shots per product type from the live eBay set, at most 5 Needs image items with item-specific prompts and reference photos, uploaded photos added as a fix (not an experiment), generic image-prompt rules removed |
| [`69-post-sale-label-marketing/`](69-post-sale-label-marketing/) | Backlog (Not started) | Post-sale QR label funnel: find why it underperforms, track scan → claim → opt-in → purchase, simple Marketing admin page, one profit-checked offer or label test, marketplace review import go/no-go |
| [`70-smart-ctr-and-nonblocking-multibuy/`](70-smart-ctr-and-nonblocking-multibuy/) | Done (2026-12-21) | Judge CTR on eBay search CTR against our own category or store benchmark with a floor, stop repeating failed CTR experiments, and make multi-buy store hygiene that never holds the experiment slot |
| [`71-ebay-market-comps/`](71-ebay-market-comps/) | Done (2026-12-22) | Official eBay Browse API active-competition comps plus cached, capped free-tier sold comps (CompSniper / Soldgraph), fed into listing diagnosis as evidence and flags only; $0, no scraping |
| [`72-winner-cloning-and-impression-growth/`](72-winner-cloning-and-impression-growth/) | Done (2026-12-22) | Rank clone proposals when a hero-photo or title change wins, fill Recommended item specifics, boost ads only on proven converters inside plan 54 limits, and order / size watcher offers with plan 71 price position; proposals first, every live write gated |
| [`73-crew-parcel-draft-and-incoming/`](73-crew-parcel-draft-and-incoming/) | Not started | Crew writes its parcel draft straight into Plan Next Parcel (only its own rows), counts stock on the way, lists products missing a ¥ price with a quote box, and adds an Incoming tab with tracking, ETA and provisional landed cost; 1688 lookup deferred |

**Status** values: `Not started` · `Active` · `Paused` · `Done (YYYY-MM-DD)`. Keep in sync with the top index and each plan README — [`.cursor/rules/plans.mdc`](../../../.cursor/rules/plans.mdc).

## Chat slug

`Do KK brain/<kebab> phase N` — example: `Do KK brain/foundation phase 1`.
