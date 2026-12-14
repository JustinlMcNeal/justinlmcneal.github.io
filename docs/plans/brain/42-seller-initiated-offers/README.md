# KK Brain — seller-initiated offers

**Goal:** Send eBay offers to interested buyers (watchers) on eligible listings automatically, only when the offer price stays at or above plan 54's hard floor, within eBay's offer limits and a daily cap, and judge the result on true profit.

**Done when:** A scheduled tick finds eligible listings, picks a discount that clears the hard floor, sends at most the daily cap of offers without Confirm when `seller_offer_auto` is on (otherwise drafts a Confirm bell), never touches do-not-list, backorder, frozen coin listings or SKUs with open plan 49/54 experiments, never re-sends to the same listing inside eBay's waiting period, logs every send, judges conversion and settled profit after 3 days, and writes one health note per day on failure; live proof is in `EVIDENCE.md`; every PHASES row is Done.

**Status:** Done (2026-12-13)

**Auto-chain:** off

**Gated phases:** 5, 6

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-13 11:21 PM ET (t182u): do the next 5 plans (42, 45, 31, 50, 39) the same way as 47/49/54, using as little usage as possible while still delivering a solid outcome; auto-approve everything including migrations, gated phases, live eBay seller-initiated offers and cap raises; ask nothing. It does not lift DO-NOT-LIST, site-only backorder, the profit floor, the frozen coin listings, no customer email or push outside eBay's own offer feature, or no spend.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · price floor [`../54-price-ads-offer-optimizer/README.md`](../54-price-ads-offer-optimizer/README.md) · pricing acts [`../16-pricing-ads-acts/README.md`](../16-pricing-ads-acts/README.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-13 (what changed and why)

Phases went from **13 to 6**.

| Finding | Change |
|---|---|
| 13 phases, with separate decision, lever, client, policy, preview/confirm, tick, bell/cron, runbook and close jobs. | Merged into 6: promote and findings; schema plus pure rules and Negotiation client; modes, tick, cron and runbook; apply and deploy; live smoke and arm; push and close. Offline proofs are folded into each phase's exit. |
| Floor was a soft ~$2 bar and "no hard max %". | Offer price must be at or above plan 54's hard floor: landed + eBay fee (13.25% + $0.40) + ad fee + label, leaving at least max($1.00, 10% of landed). Reuse `priceOfferOptimizeCore` / `brainPriceFloor`. Missing cost refuses. |
| "No extra daily caps"; auto on by default. | Daily cap `daily_caps.ebay_seller_offer` = 5 sends per Eastern day (auto-raised only up to 10). `seller_offer_auto` seeded false and turned on only after the live smoke. |
| 15-minute tick. | Every 2 hours at minute 35 (`35 */2 * * *`), offset from crons 113–118; offers last 2 days, so a faster tick adds nothing. |
| No protection for frozen coins or concurrent experiments. | Skip KK-0067, KK-0069, KK-0067-0069B (listing ids 377636106571, 377636107901, 377722042996) and any SKU with an open real experiment (plan 49 title, plan 54 price/ads/offer). |
| No eBay frequency rule. | One offer per listing per 4 days (eBay allows a new offer to the same buyers only after the previous one ends plus its waiting period); skip a listing that already has a running markdown or a sent offer still open. |
| No idempotency or retries. | Send log keyed by listing id plus Eastern date; a retry re-checks `find_eligible_items` first; 429/5xx retried up to 2 more times with backoff. |

## Locked decisions (audited 2026-12-13)

| Topic | Decision |
|---|---|
| API | eBay Negotiation API: `GET /sell/negotiation/v1/find_eligible_items`, `POST /sell/negotiation/v1/send_offer_to_interested_buyers`, header `X-EBAY-C-MARKETPLACE-ID: EBAY_US`. One listing per send. |
| Offer | Discount 5%, 10% or 15%, largest that keeps the offer price at or above the hard floor; duration 2 days (eBay allows 2 to 4). Message: short fixed template, no links, no contact info, no brand or licensed names. No discount clears the floor: skip. |
| Floor | Plan 54 hard floor (`priceOfferOptimizeCore` floor with minimum margin). Stacking with a markdown or Best Offer is allowed only if the effective buyer price clears the floor. |
| Eligibility | Returned by `find_eligible_items`; `ebay_do_not_list` false (fail closed); not site-only backorder; sellable qty above 0; not a frozen coin listing; no open real experiment on the SKU; no offer sent to that listing in the last 4 days; daily cap not reached. |
| Paths | Confirm path: `seller_offer_preview` writes a `seller_offer_draft` bell and decision, `seller_offer_confirm` sends one offer. Auto path: `seller_offer_tick` sends when `seller_offer_auto` is on, else drafts bells. No undo (eBay cannot recall an offer). |
| Flags | `act_type_enabled.ebay_seller_offer` true after deploy; `seller_offer_auto` false until the live smoke, then true. Kill switch `acts_enabled` and unreadable settings fail closed. |
| Log | `brain_seller_offer_log` (listing id, sku, discount pct, offer price cents, floor cents, status, offer id, sent_at, outcome, profit); RLS admin SELECT, service role ALL, anon revoked. |
| Judge | After 3 days, mark converted when an eBay order for the listing arrived in the window at or near the offer price; record settled profit (plan 47 true profit). Outcomes feed the discount choice later; no model. |
| Cron | `brain-seller-offer-tick`, `35 */2 * * *`, body `{"mode":"seller_offer_tick"}`, `x-cron-secret` header with placeholder, timeout 60000. |
| Host | `brain-ebay-pulse` mode `seller_offer_tick`, calls `brain-safe-act` mode `seller_offer_auto`. Add no Edge function. Avoid `adminNav.js`, `brainPulseSensors.ts`, `brainLogCore.ts` unless unavoidable; the bell theme can reuse an existing theme. |
| Health | Tick failure or a failed send: one health decision and bell per Eastern day, dedupe `seller-offer-fail:<eastern_date>`. |
| Migration | Prefix `20270227`; phase 1 confirms it is free. |

## Not this plan

- Best Offer settings (plans 16 and 54); inbound offers and counters (plan 46); volume discounts (plan 15); ending listings; customer email or push outside eBay's offer feature; spend.

## Constraints

- SQL through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`. No `node:*` under `supabase/functions`. Never print secrets or buyer names. Back up before editing uncommitted files; never delete them.
- Do not touch plan 20 files, crons 96, 97, 111, 113–118, `products.html` or `listingDraft.js`.

## How to execute

Auto-chain and auto-run-gated are on. Slug `Do KK brain/seller-initiated-offers phase N`, one phase per job. Phase 6 pushes only named files from a temp worktree off `origin/main`, no force, then closes the plan.

## Phase 1 findings

Run 2026-12-13 (phase 1, read-only): migration prefix `20270227` free (no file). No Negotiation client exists in `supabase/functions`. `scripts/supabase/send-ebay-watcher-offers.mjs` exists as a manual sender reference. `act_type_enabled.ebay_seller_offer` does not exist yet. Floor helpers exist: `brainPriceFloor.ts`, `priceOfferOptimizeCore.ts` (plan 54). Crons 111, 113–118 active; this plan adds one cron and changes none. Only plan 20 is Active elsewhere and it does not list these files. Plans 07, 09, 16 Done.