# Plans

Where we plan cross-project work for KK. Feature/ops detail can still live under `docs/pages/`, `docs/ops/`, and `docs/ebayAPI/`; small follow-ups still go in [`../todo.md`](../todo.md) / [`../todoPersonal.md`](../todoPersonal.md).

| Path | Status | What |
|---|---|---|
| [`roadmap.md`](roadmap.md) | — | Ranked priorities across domains. Read this first. |
| [`../plan-authoring.md`](../plan-authoring.md) | — | **Required** lean 2-file bar (README ≤ ~5 KB + PHASES, 3–5 chunky phases, no cutting corners). |
| [`_template/`](_template/) | — | **Not a plan** — copy into a domain folder to start a new numbered plan (then expand). |
| [`brain/`](brain/) | — | Cross-channel KK Brain (automation foundation, pods, fiscal gates) · start-to-finish map [`brain/ENDGAME.md`](brain/ENDGAME.md) |
| [`brain/01-foundation/`](brain/01-foundation/) | Done (2026-12-05) | Vision, locks, architecture, SKU score/revive, marketing context, Pulse handoff — **docs only** · [`HANDOFF.md`](brain/01-foundation/HANDOFF.md) |
| [`brain/01b-dispatch-bridge/`](brain/01b-dispatch-bridge/) | Done (2026-12-05) | Cursor ↔ Smojo (KK Crew) webhook dispatch · [`SETUP.md`](brain/01b-dispatch-bridge/SETUP.md) |
| [`brain/02-ebay-pulse/`](brain/02-ebay-pulse/) | Parked (email) | eBay/Brain Pulse v1 — [`RUNBOOK.md`](brain/02-ebay-pulse/RUNBOOK.md) · `brain-ebay-pulse` deployed; preview verified; delivery waits for web-app notifications |
| [`brain/03-notifications/`](brain/03-notifications/) | Done (2026-12-06) | Web-app notifications (admin bell) · [`EVIDENCE.md`](brain/03-notifications/EVIDENCE.md) · 7 AM ET cron + signed-in bell check verified |
| [`brain/04-safe-acts/`](brain/04-safe-acts/) | Done (2026-12-07) | One-click, lower-only eBay qty fixes from the admin bell, with audit + undo + 10/day cap · live smoke passed on KK-0002-GREEN |
| [`brain/05-decision-log/`](brain/05-decision-log/) | Done (2026-12-07) | One decision log for every proposal, act and experiment |
| [`brain/06-sku-score/`](brain/06-sku-score/) | Done (2026-12-07) | Overall + per-platform SKU scores |
| [`brain/07-learning-loop/`](brain/07-learning-loop/) | Done (2026-12-07) | One-lever experiments, keep / revert / inconclusive |
| [`brain/08-revive-workflow/`](brain/08-revive-workflow/) | Done (2026-12-07) | Revive checklist state machine, propose-end |
| [`brain/09-trust-and-seatbelts/`](brain/09-trust-and-seatbelts/) | Done (2026-12-07) | Kill switch, caps, health, usage governor, security audit |
| [`brain/10-brain-page/`](brain/10-brain-page/) | Done (2026-12-08) | Admin Brain page |
| [`brain/11-push-and-chat/`](brain/11-push-and-chat/) | Done (2026-12-08) | Push + in-app Brain chat; settles email and plan 02 |
| [`brain/12-support-drafts/`](brain/12-support-drafts/) | Done (2026-12-08) | Buyer-message drafts + approval queue |
| [`brain/13-restock-parcel/`](brain/13-restock-parcel/) | Done (2026-12-08) | Days-of-cover restock + parcel generator |
| [`brain/14-listing-acts/`](brain/14-listing-acts/) | Done (2026-12-08) | Approved title / description / image changes |
| [`brain/15-bundles-engine/`](brain/15-bundles-engine/) | Done (2026-12-09) | Bundle detection + approved push |
| [`brain/16-pricing-ads-acts/`](brain/16-pricing-ads-acts/) | Done (2026-12-09) | Ads, Best Offer, price inside floors |
| [`brain/17-site-pod/`](brain/17-site-pod/) | Done (2026-12-09) | KK site sensors, fire sale, backorder, CTA rotation |
| [`brain/18-advisor/`](brain/18-advisor/) | Done (2026-12-09) | Weekly Advisor digest |
| [`brain/19-new-item-sourcing/`](brain/19-new-item-sourcing/) | Done (2026-12-09) | Trial-SKU sourcing pipeline |
| [`brain/20-brain-1-0-close/`](brain/20-brain-1-0-close/) | Active | Brain 1.0 acceptance (eBay + site) |
| [`brain/21-amazon-pod/`](brain/21-amazon-pod/) | Not started | Amazon pod, gated ~$150/mo profit |
| [`brain/22-social-creative-pod/`](brain/22-social-creative-pod/) | Not started | Creative + social, gated ~$200/mo profit |
| [`brain/23-tiktok-shop/`](brain/23-tiktok-shop/) | Not started | TikTok Shop after Amazon is stable |
| [`brain/24-brain-complete/`](brain/24-brain-complete/) | Not started | Brain 2.0: all channels accepted |
| [`brain/25-profit-sot-audit/`](brain/25-profit-sot-audit/) | Done (2026-12-09) | Audit the Orders-page profit number, drift check, gate tracker feed |
| [`brain/26-analytics-views/`](brain/26-analytics-views/) | Done (2026-12-14) | One cheap SQL data layer for sensors, scores and the Brain page |
| [`brain/27-policy-guard/`](brain/27-policy-guard/) | Done (2026-12-10) | Policy packs as data; policy_warning runs before every write |
| [`brain/28-listing-creation-pipeline/`](brain/28-listing-creation-pipeline/) | Done (2026-12-13) | List-everywhere drafts from an admin product |
| [`brain/29-image-pipeline/`](brain/29-image-pipeline/) | Done (2026-12-13) | Improved photos with before/after approval and undo (creative decision) |
| [`brain/30-restock-raise-acts/`](brain/30-restock-raise-acts/) | Done (2026-12-13) | Confirmed raise of eBay qty after parcels arrive |
| [`brain/31-parcel-automation/`](brain/31-parcel-automation/) | Done (2026-12-14) | Inbound tracking, door-time estimates, receiving checklist, Baestao decision |
| [`brain/32-seasonal-engine/`](brain/32-seasonal-engine/) | Done (2026-12-14) | Season calendar, themed parcels, seasonal tilt |
| [`brain/33-market-intel/`](brain/33-market-intel/) | Done (2026-12-14) | Approved-source comps and demand signals (ban-risk safe) |
| [`34-cta-ab-rotation/`](34-cta-ab-rotation/) | Done (2026-12-15) | Packing-insert and 15% QR offer experiments |
| [`brain/35-reviews-and-ugc/`](brain/35-reviews-and-ugc/) | Done (2026-12-15) | Review timing, sentiment into scores, quality pings |
| [`brain/36-books-and-tax/`](brain/36-books-and-tax/) | Done (2026-12-15) | Mileage prompts, tax export, true P&L (read-only) |
| [`brain/37-cashflow-forecast/`](brain/37-cashflow-forecast/) | Done (2026-12-15) | Cash runway and "can we afford it" answers |
| [`brain/38-crew-bots-and-mobile/`](brain/38-crew-bots-and-mobile/) | Done (2026-12-10) | Real KK Crew departments, phone-first approvals, away mode |
| [`brain/39-brain-evals/`](brain/39-brain-evals/) | Done (2026-12-14) | Golden cases, decision-quality score, pre-flight for new acts |
| [`brain/40-brain-end-game/`](brain/40-brain-end-game/) | Not started | Brain complete: the whole end game accepted |
| [`brain/41-crew-specialist-bots/`](brain/41-crew-specialist-bots/) | Backlog (Parked 2026-12-10) | KK Support under Smojo + Crew org chart; listing agent is plan 66 |
| [`brain/42-seller-initiated-offers/`](brain/42-seller-initiated-offers/) | Done (2026-12-13) | eBay Negotiation: send offers to interested buyers (confirm + auto) |
| [`brain/43-sku-score-accuracy/`](brain/43-sku-score-accuracy/) | Done (2026-12-14) | More accurate nightly SKU scores: allocated profit, site score, overall weights |
| [`brain/44-traffic-impressions/`](brain/44-traffic-impressions/) | Done (2026-12-15) | First-party site traffic, eBay impressions, and score use after counts exist |
| [`brain/45-experiment-review/`](brain/45-experiment-review/) | Done (2026-12-14) | More accurate daily experiment review, matching proposal apply, visible results, and a morning note |
| [`brain/47-ebay-order-finance-sync/`](brain/47-ebay-order-finance-sync/) | Done (2026-12-13) | Keep eBay order and finance sync separate, run finance after orders, and settle labels and later order changes |
| [`brain/48-sale-channel-qty-sync/`](brain/48-sale-channel-qty-sync/) | Done (2026-12-13) | Automatic quantity sync: sale/cancel/drift pushes current sellable stock, lowers first, capped auto-raise, no Confirm |
| [`brain/49-listing-text-optimizer/`](brain/49-listing-text-optimizer/) | Done (2026-12-13) | Rewrite eBay titles and descriptions from sales data, apply without Confirm, judge on profit, and retry a later version against the winner |
| [`brain/50-revive-relist/`](brain/50-revive-relist/) | Done (2026-12-14) | Start the next listing fix for a quiet SKU, count a try only after it ran, and propose an end only after applied tries fail |
| [`brain/51-listing-photo-optimizer/`](brain/51-listing-photo-optimizer/) | Done (2026-12-14) | Change one eBay photo for profit, store WebP, copy that change onto the same KK site product, and leave site-only photos alone while that channel is off |
| [`brain/52-listing-create-after-receive/`](brain/52-listing-create-after-receive/) | Done (2026-12-13) | After receive, create a listing only when that channel has none, publish a complete draft, and leave an already listed SKU on quantity sync |
| [`brain/53-bundle-listing-create/`](brain/53-bundle-listing-create/) | Done (2026-12-14) | Create a pack listing when the team marks it or the profit check says it is worth selling, and leave a weak pack for revive |
| [`brain/54-price-ads-offer-optimizer/`](brain/54-price-ads-offer-optimizer/) | Done (2026-12-13) | Change one price, ad rate, or Best Offer setting from that channel's sales and profit, keep channel prices separate, and later try a new value against the winner |
| [`brain/55-walmart-pod/`](brain/55-walmart-pod/) | Backlog (Parked 2026-12-14) | Small Walmart Marketplace pod after Amazon: GS1/~$1k capital gate, seller API, lower-only qty |
| [`brain/56-brain-activity-log/`](brain/56-brain-activity-log/) | Done (2026-12-14) | Activity + Tools; plain expand, SKU links, inline Approve/Deny, hold clarity, photo thumbs; soft-refresh 30s (Activity/Crew) |
| [`brain/57-scores-tab-upgrade/`](brain/57-scores-tab-upgrade/) | Done (2026-12-14) | Performance tab (was Scores): dense rows, proposals+Approve, multi-metric chart, experiment-end rescore |
| [`brain/58-autonomous-revive-qty-promos/`](brain/58-autonomous-revive-qty-promos/) | Done | Autonomous revive via optimizers, one revive bell item per SKU, auto eBay qty lower, multi-buy when floor clears, one promo source + automatic fire sales |
| [`brain/59-site-marketing-campaigns/`](brain/59-site-marketing-campaigns/) | Backlog (Not started) | KK site marketing campaigns: goal + window + tactics (fire sale, consented SMS, banner, coupon), lift vs baseline, consent gaps, owner go per send |
| [`brain/60-ebay-label-cost-cut/`](brain/60-ebay-label-cost-cut/) | Done (2026-12-15) | Cut eBay label cost: Shippo rate quotes per weight tier, cheaper-service picker, capped shipping-service changes with undo. Label spend is 3.7x net profit on 88 orders |
| [`brain/61-ebay-visibility-triage/`](brain/61-ebay-visibility-triage/) | Done (2026-12-15) | Triage why 24 of 46 eBay listings get under 50 impressions (13,924 impressions, 54 views in 30 days): lost-click queue, cause and owner, official-API rank probe, capped category/specifics fixes |
| [`brain/62-photo-impact-hero-first/`](brain/62-photo-impact-hero-first/) | Done (2026-12-15) | Hero-first photo impact on plan 51: CTR/thin pick, reorder→crop→brighten, unused-real coverage, no 14d rest after brighten-only |
| [`brain/63-activity-choices/`](brain/63-activity-choices/) | Done (2026-12-16) | Activity stays fully visible; leftover auto-job notes become happened events; remaining suggestions get Approve/Deny, conservative hold fill, 14-day Deny snooze |
| [`brain/64-family-listing-learning/`](brain/64-family-listing-learning/) | Done (2026-12-20) | Family listing learning: apply proven changes to same-type listings under a harm watch |
| [`brain/65-true-profit-floor/`](brain/65-true-profit-floor/) | Done (2026-12-16) | Hard $2 floor on conservative landed cost, fees, ads, and label; auto-raise under-floor listings inside caps; never cut price because profit is thin |
| [`brain/66-listing-diagnosis-agent/`](brain/66-listing-diagnosis-agent/) | Done (2026-12-20) | Daily listing diagnosis in funnel order, KK Listings review, existing optimizers write only the named lever |
| [`brain/67-data-based-experiment-stops/`](brain/67-data-based-experiment-stops/) | Done (2026-12-20) | End experiments on data instead of days, judge against similar unchanged listings, keep at +30%, visibility first for quiet listings |
| [`brain/68-listing-photo-coverage/`](brain/68-listing-photo-coverage/) | Done (2026-12-20) | Listing photo coverage: required shots per product type, Needs image items with item-specific prompts and reference photos, uploads added as a fix |
| [`brain/69-post-sale-label-marketing/`](brain/69-post-sale-label-marketing/) | Backlog (Not started) | Post-sale QR label funnel: find why it underperforms, track scan → claim → opt-in → purchase, simple Marketing admin page, one profit-checked offer or label test, marketplace review import go/no-go |
| [`brain/70-smart-ctr-and-nonblocking-multibuy/`](brain/70-smart-ctr-and-nonblocking-multibuy/) | Done (2026-12-21) | Judge CTR on eBay search CTR against our own category or store benchmark with a floor, stop repeating failed CTR experiments, and make multi-buy store hygiene that never holds the experiment slot |
| [`brain/71-ebay-market-comps/`](brain/71-ebay-market-comps/) | Done (2026-12-22) | Official eBay Browse API active-competition comps plus cached, capped free-tier sold comps (CompSniper / Soldgraph), fed into listing diagnosis as evidence and flags only; $0, no scraping |
| [`brain/72-winner-cloning-and-impression-growth/`](brain/72-winner-cloning-and-impression-growth/) | Done (2026-12-22) | Rank clone proposals when a hero-photo or title change wins, fill Recommended item specifics, boost ads only on proven converters inside plan 54 limits, and order / size watcher offers with plan 71 price position; proposals first, every live write gated |
| [`brain/73-crew-parcel-draft-and-incoming/`](brain/73-crew-parcel-draft-and-incoming/) | Active | Crew writes its parcel draft straight into Plan Next Parcel, counts stock on the way, lists products missing a ¥ price with a quote box, and adds an Incoming tab with tracking, ETA and provisional landed cost; 1688 lookup deferred |
| [`ebay/`](ebay/) | — | eBay marketplace plans |
| [`ebay/01-bundles/`](ebay/01-bundles/) | Done (2026-12-05) | Dedicated 2-packs + tighten buy-2 discounts to lift multi-item / profit-per-sale · [`PHASES.md`](ebay/01-bundles/PHASES.md) · [`PROMPTS.md`](ebay/01-bundles/PROMPTS.md) |
| [`web/`](web/) | — | karrykraze.com storefront plans |
| [`web/01-seo-search-console/`](web/01-seo-search-console/) | Draft | Storefront SEO + Google Search Console: pre-rendered product/collection pages, structured data, generated sitemap + Merchant feed; $0 · [`PHASES.md`](web/01-seo-search-console/PHASES.md) |
| [`web/02-ebay-reviews/`](web/02-ebay-reviews/) | PARKED (not scheduled) | Import anonymous eBay buyer feedback into product reviews and admin Orders · [`PHASES.md`](web/02-ebay-reviews/PHASES.md) |

**Status** = whole plan finished or not. Values: `Not started` · `Active` · `Paused` · `Done (YYYY-MM-DD)`. Agents keep this column in sync (close phase + reopen when new phases land) — see [`.cursor/rules/plans.mdc`](../../.cursor/rules/plans.mdc) → Index status.

## Naming

- Domains: `brain/`, `ebay/`, `amazon/`, `web/`, `inventory/`, `ops/` (add a domain README when the first plan lands).
- Plan folders: **`NN-kebab/`** matching the roadmap row, or **`NNa-kebab/`** for side plans (letters `a`, `b`, …).
- `_template/` stays unnumbered and is not a plan.
- Chat slug: “Do KK **\<domain\>/\<kebab\>** phase N” (example: `ebay/bundles phase 1`, folder `ebay/01-bundles/`).

## How a plan works

1. One milestone → one folder under `docs/plans/<domain>/`.
2. **Planning expands first** to the lean 2-file bar ([`../plan-authoring.md`](../plan-authoring.md)) — 3–5 chunky phases, Parallel/solo, prove/docs/gated close. No thin stubs. Never cut rigor to save tokens.
3. Every **new** plan has:
   - **`README.md`** — concise (≤ ~5 KB): goal, done-when, status, Locked decisions / Decisions
   - **`PHASES.md`** — phase table plus `## Phase N` Goal, Target files, Do not, Exit check
   - **No `PROMPTS.md`.** Existing 3-file plans that already have `PROMPTS.md` stay valid for `next.ps1`.
4. Historical Done plans need not gain PHASES retroactively.
5. Owner-named **side plans** may run beside the Active roadmap row.
6. Tiny follow-ups may stay in todo docs without a new folder.

## Chat workflow

```text
Chat A — planning only
  New/stub plan → concise README (≤ ~5 KB) + PHASES (table + ## Phase N specs, 3–5 chunky phases; no PROMPTS.md)
  → no implementation

Chat B / C / D — up to three implementation chats
  “Do KK <domain>/<kebab> phase N”
  → only if PHASES Parallel groups allow the set
  → each chat: that PHASES row + ## Phase N spec (or legacy PROMPTS block)
  → Exit true → mark Done → stop (do not chain phases in one chat unless `next.ps1` assigned a batch)
```

Rules:

- **Agents expand plans automatically** when creating or starting a stub — do not wait to be asked.
- **One phase per implementation chat**, unless `next.ps1` batched consecutive non-gated phases. Max **three** chats when Parallel allows. Never parallel a `solo` phase. Full rules: [`../parallel-chats.md`](../parallel-chats.md).
- Do not reopen **Locked decisions** / **Decisions**.
- If Exit is fuzzy: stop and fix PHASES in planning — no bypass.
- When a plan is Done, mark **Status** in this README, the domain README, and the plan’s README; also `roadmap.md` if it has a roadmap row.
- If a Done plan later gains new PHASES, planning flips Status back to `Active` in the same pass.
- Phase Definition of Done: [`../phase-dod.md`](../phase-dod.md).
- Planning-chat SOP: [`../planning-sop.md`](../planning-sop.md).
- Authoring: [`../plan-authoring.md`](../plan-authoring.md).
- Cursor rule: [`.cursor/rules/plans.mdc`](../../.cursor/rules/plans.mdc).

## Rules for plan files

- One plan per folder (2-file format for new plans: concise `README.md` ≤ ~5 KB + `PHASES.md` with table and `## Phase N` specs; no `PROMPTS.md`; legacy 3-file plans remain supported). Skip plan folders for small 1–2 file fixes.
- Plans say what and why. How-to detail goes in the ops/feature/page doc the work touches.
- Keep each file under ~300 lines so an agent can read it in one pass. Split a long table into its own file.

