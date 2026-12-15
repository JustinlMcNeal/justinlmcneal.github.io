# KK Brain — end game (start to 100%)

**Written:** 2026-12-05 (planning only). This is the master map of every plan needed to take the Brain from today to the full vision in [`01-foundation/VISION.md`](01-foundation/VISION.md). Each row below has its own folder (README + PHASES + PROMPTS). Nothing here is built until its plan is promoted Active.

Index: [`README.md`](README.md) · roadmap: [`../roadmap.md`](../roadmap.md) · authoring bar: [`../../plan-authoring.md`](../../plan-authoring.md)

## What "100% done" means

The Brain is done when all of this is true and proven on live data:

| Capability | Meaning |
|---|---|
| **Senses** | eBay, KK site (and later Amazon, social) feed one profit SOT (Orders page). No second source of truth. |
| **Remembers** | Every proposal and act is in one decision log. Every SKU has an overall + per-platform score with reasons. |
| **Acts safely** | Bounded writes (qty, titles, bundles, ads, offers, then price inside floors) with audit, undo, caps, and a kill switch. End-listing, spend, and gate raises stay human. |
| **Learns** | One lever at a time, windows by change type, keep / revert / inconclusive. Failed patterns are not repeated. |
| **Operates** | Restock + parcel generator, trial-SKU sourcing, buyer-message drafts Justin approves, seasonal tilt, weekly Advisor. |
| **Reaches Justin** | Admin Brain page + push + in-app chat. Smojo is the face. Email is a fallback only. |
| **Governs itself** | Usage governor (light vs heavy), health monitor, security audit, restore drill. |

**Brain 1.0** = eBay + KK site complete (plans 05-20). **Brain 2.0** = Amazon, social/creative, TikTok added behind their fiscal gates (plans 21-24, "all channels accepted"). **Brain complete** = plans 25-39 (profit audit, efficiency, policy guard, listing creation, images, restock raise, parcel automation, seasonal, market intel, CTA tests, reviews, books and tax, cash flow, crew bots and mobile, evals) all accepted, then plan 40 signs off the whole end game.

**Success metric (owner):** profit up, or plans that clearly lead to profit, or visible growth. Fiscal gates (combined monthly profit, Orders page): **$100** cover AI, **$150** Amazon, **$200** creative. Soft bar ~$2 profit / sale with context.

## Autonomy levels (what each plan unlocks)

```text
L0 sense      Pulse sensors + bell                        done (02, 03)
L1 propose    bell items with reasons                      done (02, 03)
L2 safe acts  lower-only eBay qty, confirm each            04
L3 content    titles / descriptions / bundles, approved    14, 15
L4 money      ads, offers, then price inside floors        16 (needs 09 seatbelts first)
L5 expand     Amazon / social / TikTok                     21-23 (fiscal gates)
```

Never auto, at any level: end listings, supplier switches, spend, gate raises, anything on the do-not-list, backorder SKUs on marketplaces.

## Plan map

| # | Plan | Era | Depends | Gate | Unlocks |
|---|---|---|---|---|---|
| 05 | [`decision-log`](05-decision-log/) | Remember | 04 Done | apply migration | one log for every proposal/act/experiment |
| 06 | [`sku-score`](06-sku-score/) | Remember | 05 | apply + cron | overall + per-platform scores, ranking |
| 07 | [`learning-loop`](07-learning-loop/) | Learn | 05, 06 | apply + deploy | experiments, keep/revert/inconclusive |
| 08 | [`revive-workflow`](08-revive-workflow/) | Learn | 07 | none (code) | checklist state machine, propose-end |
| 09 | [`trust-and-seatbelts`](09-trust-and-seatbelts/) | Govern | 05 | apply + deploy | kill switch, caps config, health, usage governor, security audit |
| 10 | [`brain-page`](10-brain-page/) | Operator | 05-09 | deploy (push) | Admin Brain page |
| 11 | [`push-and-chat`](11-push-and-chat/) | Operator | 10 | deploy + push send | push alerts, in-app chat, email decision |
| 12 | [`support-drafts`](12-support-drafts/) | Operate | 10, 11 | marketplace send | buyer-message drafts + approval queue |
| 13 | [`restock-parcel`](13-restock-parcel/) | Operate | 06 | apply + deploy + smoke | days-of-cover, parcel order list |
| 14 | [`listing-acts`](14-listing-acts/) | Act L3 | 07, 09 | marketplace writes | approved title/description/image changes |
| 15 | [`bundles-engine`](15-bundles-engine/) | Act L3 | 07, 09 | marketplace writes | bundle detection + approved push |
| 16 | [`pricing-ads-acts`](16-pricing-ads-acts/) | Act L4 | 07, 09, 14 | marketplace writes + trust milestone | ads, Best Offer, price inside floors |
| 17 | [`site-pod`](17-site-pod/) | Channel | 06, 10 | deploy | KK site sensors, fire sale, backorder, CTA rotation |
| 18 | [`advisor`](18-advisor/) | Operate | 07, 10 | cron | weekly digest, gate-raise suggestions |
| 19 | [`new-item-sourcing`](19-new-item-sourcing/) | Grow | 13, 17 | spend per parcel | trial-SKU pipeline, Baestao decision |
| 20 | [`brain-1-0-close`](20-brain-1-0-close/) | Close | 05-19 | owner sign-off | Brain 1.0 (eBay + site) accepted |
| 21 | [`amazon-pod`](21-amazon-pod/) | Channel | 20 + $150 gate | spend + marketplace | Amazon on the same Brain |
| 22 | [`social-creative-pod`](22-social-creative-pod/) | Channel | 17, 20 + $200 gate | spend | creative + social to site |
| 23 | [`tiktok-shop`](23-tiktok-shop/) | Channel | 21 stable | owner go | TikTok Shop on the same Brain |
| 24 | [`brain-complete`](24-brain-complete/) | Close | 20-23 | owner sign-off | **Brain 2.0**: all channels accepted (folder name kept; not the final close) |
| 25 | [`profit-sot-audit`](25-profit-sot-audit/) | Trust | 05 | apply + deploy | audited profit number, drift check, gate tracker feed |
| 26 | [`analytics-views`](26-analytics-views/) | Efficiency | 05, 06 | apply | one cheap data layer for sensors, scores and the page |
| 27 | [`policy-guard`](27-policy-guard/) | Govern | 05, 09 | apply + deploy | policy packs as data, policy_warning, runs before every write |
| 28 | [`listing-creation-pipeline`](28-listing-creation-pipeline/) | Operate | 14, 15, 27 | marketplace writes | list-everywhere drafts from an admin product |
| 29 | [`image-pipeline`](29-image-pipeline/) | Act | 14, 07 | spend + marketplace writes | improved photos with before/after approval and undo |
| 30 | [`restock-raise-acts`](30-restock-raise-acts/) | Act | 04, 09, 13, 17, 27 | marketplace writes | confirmed raise of eBay qty after parcels arrive |
| 31 | [`parcel-automation`](31-parcel-automation/) | Operate | 13 | owner go | inbound tracking, door-time estimates, receiving, Baestao decision |
| 32 | [`seasonal-engine`](32-seasonal-engine/) | Operate | 13, 14, 15 | none or deploy | season calendar, themed parcels, seasonal tilt |
| 33 | [`market-intel`](33-market-intel/) | Sense | 07 | risk accept | approved-source comps and demand signals |
| 34 | [`cta-ab-rotation`](34-cta-ab-rotation/) | Grow | 17, 07 | deploy | packing-insert and QR offer experiments |
| 35 | [`reviews-and-ugc`](35-reviews-and-ugc/) | Grow | 06, 17 | deploy | review timing, sentiment into scores, quality pings |
| 36 | [`books-and-tax`](36-books-and-tax/) | Operate | 25 | none | mileage prompts, tax export, true P&L (read-only) |
| 37 | [`cashflow-forecast`](37-cashflow-forecast/) | Operate | 25, 13, 36 | none | cash runway and "can we afford it" answers |
| 38 | [`crew-bots-and-mobile`](38-crew-bots-and-mobile/) | Operator | 10, 11, 18 | deploy | real KK Crew departments, phone-first approvals, away mode |
| 39 | [`brain-evals`](39-brain-evals/) | Govern | 05, 07, 09 | apply | golden cases, decision-quality score, pre-flight for new acts |
| 40 | [`brain-end-game`](40-brain-end-game/) | Close | 20, 24, 25-39 | owner sign-off | **Brain complete**: the whole end game accepted |
| 41 | [`crew-specialist-bots`](41-crew-specialist-bots/) | Operator | 38, 12, 20 + promote | parked | KK Support + KK Listings/Merch under Smojo; Marketing deferred |
| 42 | [`seller-initiated-offers`](42-seller-initiated-offers/) | Act | 07, 09, 16 | marketplace writes + cron | Negotiation API: offers to interested buyers (confirm + auto) |

Existing: 01 foundation (Done), 01b dispatch bridge (Done), 02 ebay-pulse (Parked: email), 03 notifications (Active: first 7 AM run + bell check), 04 safe-acts (Active: phase 7 live smoke).

## Critical path and parallel runs

```text
04 -> 05 -> 06 -> 07 -> 08
        \-> 09 ----------\
05,06,07,08,09 -> 10 -> 11 -> 12
06 -> 13 -> 19
07+09 -> 14 -> 16        07+09 -> 15
06+10 -> 17 -> 19, 22    07+10 -> 18
05..19 -> 20 -> (21, 22, 23 behind gates) -> 24
```

Safe to run side by side (different files, different tables): 08 with 09; 13 with 14 or 15; 17 with 18. Never run two plans that both change `brain-ebay-pulse`, `brainPulseSensors.ts`, or `js/shared/adminNav.js` at once.

## Rules that apply to every plan below

- **Auto-chain starts off.** `next.ps1` dispatches phase 1 of any plan whose README says `Auto-chain: on`. Flip a plan to `on` only when you promote it (or tell Smojo `complete plan <X>`). Leaving all 20 on would launch them together.
- **Gated phases** (live DB apply, deploy, cron, marketplace writes, spend, push or email sending) wait for owner go (`WAITING ON OWNER`) unless a plan's README explicitly carries `**Auto-run-gated:** on` (only permitted for internal DB/Edge/cron plans with zero marketplace writes, spend, customer email/push, or `git push` to `main`, such as `06-sku-score`).
- Admin stock is the SOT. Orders-page profit is the profit SOT. Never invent a second one.
- Ban risk is the #1 fear: official APIs and first-party data only. No scrape-to-reprice. Any gray-area tool needs a written risk accept first.
- Every write goes through the decision log (from 05 on), has a daily cap, respects the kill switch (from 09 on), and has a checkable undo or an explicit "no undo" note.
- Usage: classify every scheduled job light or heavy. At ~70% of the weekly Super pool only light work runs ([`01-foundation/USAGE.md`](01-foundation/USAGE.md)).
- Workers never print secrets, never push to main, never apply migrations or deploy unless a PROMPTS block says so.
- Each plan ends with a close phase that sets Status in the plan README, `docs/plans/README.md`, and `brain/README.md` to `Done (date)`, and keeps `roadmap.md` in sync.

## Plan summaries (contract each folder expands)

**05 decision-log.** `brain_decisions` (id, ts, actor, sku, platform, lever, proposal, rationale, status proposed/approved/acted/reverted/inconclusive/dismissed/failed/expired, metrics_before/after, policy_flags, usage_class, plus dedupe_key, issue_key, is_test), `brain_decision_events` (append-only status history), `brain_metric_snapshots`, shared helpers `_shared/brainLogCore.ts` and `_shared/brainLog.ts`. Backfill from `brain_notifications` + `brain_act_log`. Bell dismiss and Act-link move a decision through DB triggers. From here every proposal and act writes a decision row: proposals fail open, marketplace writes fail closed. Read API for admins (`v_brain_decisions_recent`, `v_brain_decisions_open`; test rows excluded). RLS admin read, service write.

**06 sku-score.** `brain_sku_scores` + history. Inputs and weight order from [`01-foundation/SKU-SCORE.md`](01-foundation/SKU-SCORE.md): profit, velocity, listing health, stock health, cross-channel upside. Overall + per platform, with a why-JSON. Nightly compute function + cron. Feeds Pulse ranking. Do-not-list items excluded from marketplace scores. Coefficients are tuned and recorded, not guessed once.

**07 learning-loop.** `brain_experiments`: one active experiment per SKU, one lever, hypothesis, baseline snapshot, window by change type (image 7-10d, title 10-14d, price/ads 14-21d, stretch if few impressions), evaluator job, outcome keep/revert/inconclusive. Auto-revert only on clear harm (profit/unit or CTR collapse) and only for levers that have an act with undo. Relaunch-week as one labeled package.

**08 revive-workflow.** [`01-foundation/REVIVE-CHECKLIST.md`](01-foundation/REVIVE-CHECKLIST.md) as a per-SKU state machine on top of experiments: start triggers, ordered levers, skips logged, result log shape, propose-end package. Ending a listing stays a human act.

**09 trust-and-seatbelts.** `brain_settings` (global kill switch, per-act-type enable, caps), brain-safe-act reads caps from it, a heartbeat check that alerts if the 7 AM build is missed, a failed-act anomaly stop, usage governor (light/heavy classes, 70% throttle, manual usage entry since the dashboard has no API), security audit of every brain table/function/secret, backup and restore drill for brain tables, DB-password rotation checklist.

**10 brain-page.** `pages/admin/brain.html`: Today, Decisions, Experiments, SKU scores heat list, Revive board, Acts + Undo, Gate and profit progress, Usage and health, Settings (kill switch, caps). Built tab by tab. Works on a phone (PWA).

**11 push-and-chat.** Push for action-level items through the existing `send-push-notification`, notification prefs, in-app Brain chat (`brain-chat` function with read-only tools over brain data; it can create proposals but never writes to marketplaces). Decide email: fallback or retire. Closes or retires parked plan 02.

**12 support-drafts.** Ingest buyer messages through an official API, draft a reply with order context in the chill-but-professional voice, approval queue (Brain page + push), send only after Justin approves, PII handled per owner lock, every message notifies. If the API cannot send, fall back to copy-to-clipboard. Never auto-send.

**13 restock-parcel.** Days-of-cover from 30d velocity (90d secondary) via sellable qty, parcel generator extending Parcel Planner math (`parcelPlanMath.js`): hard cap 8.5 kg physical or charged, soft cap ~$500 and ~50% of last 30d profit, ~$50 trial slot, seasonal weighting, Plan 08 `stop_restocking` seatbelt. `mode:"restock"` calibrates compute-only; daily `sensorRestockParcel` + `mode:"store"` writes the `restock` bell + decision. Never orders anything.

**14 listing-acts.** Title / description / specifics rewrite drafts and image-gap proposals, approve then apply through the existing eBay listing update path, one lever, logged as an experiment. Image improvement is heavy work behind the creative decision. Do-not-list and policy sniff before any draft.

**15 bundles-engine.** Detect bundle candidates where the math clears (learnings from `ebay/01-bundles`), draft the bundle, create through existing tooling, virtual-bundle qty rules respected, approve then push. Tune buy-2 discounts from data.

**16 pricing-ads-acts.** Dynamic floors (soft ~$2 with context, landed CPI, fees, ads). Ad rates including 0% when the sale stays above the bar. Best Offer rules. Price changes propose then confirm; bounded auto only after a trust milestone Justin sets (first N confirmed). Seatbelts: max dollars moved per day, never a negative-profit sale. Never ends listings.

**17 site-pod.** KK site sensors into the Brain, fire-sale of dead stock when the economics work, backorder/hack-order (4-6 week) flow on the site only, 15% QR CTA rotation and packing-insert notes, coupon and review signals.

**18 advisor.** Weekly digest (heavy, throttled at 70%): process improvements, tool suggestions, gate-raise suggestions, usage and cost review, from the decision log, scores, and experiments. Suggestions only.

**19 new-item-sourcing.** Trial-SKU gate: demand signal, source comparison (Baestao default vs direct 1688/Alibaba/AliExpress), landed economics, hard nos (brand/IP, liquids, electronics limits), channel fit, ~$50 trial slot inside a parcel, manual "find supplier alts" button, Baestao MCP decision, written research-ban-risk policy.

**20 brain-1-0-close.** End-to-end audit against the "100% done" table, 30-day steady-state evidence (zero unaudited writes, kill-switch drill, restore drill), runbook, handoff, retire or close parked pieces, owner sign-off.

**21 amazon-pod** (gate $150). Decide SP-API (~$40/mo, owner 2026-12-06) re-enable, Amazon policy pack, listings and qty sync parity, Pulse for Amazon, cross-learning with eBay, SKU-unique experiments. Reuses existing `amazon-*` functions.

**22 social-creative-pod** (gate $200). Pick the creative tool (Higgsfield-class or better), UGC review video, posting via existing social functions, attention to site, time-boxed campaigns, separate budget.

**23 tiktok-shop** (after Amazon is stable, owner go). Policy pack, listing sync, list-everywhere defaults.

**55 walmart-pod** (after Amazon; Backlog). Small channel: no Walmart monthly fee, but ~$1k GS1/capital gate, seller approval, official Marketplace API, ≤10 SKU lower-only qty smoke. TikTok is not a hard depend — pick TikTok and/or Walmart after 21 based on cash and attention.

**56 brain-activity-log** (Backlog). One Activity tab on the Brain page: proposals, Justin approvals, writes, offers, noise — filters + department; retires Today/Decisions/Experiments/Revive/Acts as separate tabs.

**24 brain-complete (Brain 2.0).** Audit across all pods (Amazon, social, TikTok, and later Walmart if promoted), handoff, retire parked items, owner sign-off that all channels are accepted. Not the final close: plan 40 is.

## Owner decisions still open (each plan asks at its start, with a default)

| Plan | Question | Default if you shrug |
|---|---|---|
| 09 | How is weekly usage entered (manual number vs estimate)? | Manual number on the Brain page |
| 11 | Keep email as fallback or retire it? | Retire email after push proves out |
| 12 | Can eBay messages be sent through the API for your account? | Owner will add the messaging scope himself later (2026-12-06). Draft + copy-to-clipboard until then. |
| 14 | Which image tool for "vendor baseline to improved"? | Defer images until creative decision |
| 16 | What is the trust milestone for bounded auto-price? | First 20 confirmed price acts with no revert |
| 19 | Allow Baestao MCP? | Parked until 13 is live |
| 21-23 | Gate wording (profit vs revenue)? | Combined monthly profit, as locked |

## Sequencing advice

Build order if you want profit sooner: 05, 06, 09 (small, unblocks everything), then 13 (restock) and 07 (learning) in parallel, then 10 (page), 14/15, 16, and the rest. The gated pods wait on money, not on code.

## Corrections from the plan authors (2026-12-05, repo-grounded)

These override the first-draft wording above where they differ. Each is recorded in the plan's own README.

| Topic | Finding | Effect |
|---|---|---|
| Function cap | The project is at about 100 functions (Supabase returned 402 on 2026-12-05). | **No plan adds a function.** Plans add `mode:` values to `brain-ebay-pulse` or `brain-safe-act`, or views. Plan 11 adds `brain-chat` only if its phase 1 finds room. |
| Gates | Apply, deploy, cron and live-smoke phases are gated everywhere, even where the table above says "none" (13) or only "apply" (05) or only "deploy" (17). | Gated phases are listed in each plan README. Workers never run them. |
| Advisor trigger (18) | The dispatch bridge has no scheduler and there is no function slot for a cron. | Default is a weekly Smojo dispatch task. A cron is added only if you override it in the plan README. |
| Support (12) | The repo has no eBay messaging client, and the OAuth scopes do not include messaging. | Phase 6 is a gated live read to prove it. Until then: draft plus copy-to-clipboard. |
| Listing images (14) | Image changes need a creative decision. | v1 is titles, descriptions and specifics only. Image gaps are proposals. |
| Ads at 0% (16) | The ads path clamps bids at 2%. | 0% means removing the listing ad, not a 0% bid. |
| Bundles (15) | A newly created bundle has no automatic undo (undo would mean ending it). | Smoke uses a buy-2 percent change, which does have undo. |
| Amazon price (21) | **Resolved 2026-12-06:** owner says the real price is probably ~$40/mo. | Plan with $40. Still confirm in Seller Central before paying. |
| Backorder wording (17) | **Locked 2026-12-06: 4-6 weeks** (under-promise; ~7 days door time plus a consolidated parcel). | Plan 17 now changes the storefront copy from 3-4 to 4-6 weeks (phase 8, live on push in phase 9). |
| Close timing (20, 24) | The 30-day evidence window cannot be rushed. | The sign-off phases are gated so auto-chain does not stall on day 1. |

## Extension plans 25-40 (added 2026-12-06)

| # | What it adds | Why it is here |
|---|---|---|
| 25 profit-sot-audit | Reconciles the Orders-page profit, drift check, gate tracker feed | Every gate, score and floor trusts that number |
| 26 analytics-views | One cheap SQL layer behind sensors, scores and the Brain page | Efficiency: fewer duplicate queries |
| 27 policy-guard | Policy packs as data, runs before every write | The #1 fear is a ban |
| 28 listing-creation-pipeline | List-everywhere drafts from an admin product | "Default list everywhere" in CHANNELS |
| 29 image-pipeline | Improved photos with before/after approval and undo | Vendor baseline to better photos; manual upload first, $0 |
| 30 restock-raise-acts | Confirmed raise of eBay qty after parcels arrive; relist is propose-only | Plan 04 only lowers |
| 31 parcel-automation | Tracking you type, late flags, receiving checklist, Baestao decision (parked) | Closes the restock loop |
| 32 seasonal-engine | Season calendar, themed parcel share (default 25%), seasonal proposals | Beanies, holidays, gift tilt |
| 33 market-intel | Comps and demand from approved sources only; Apify actors not accepted by default | Research without ban risk |
| 34 cta-ab-rotation | 28-day packing-insert and QR offer tests in `brain_cta_tests` | Marketing measured, not guessed |
| 35 reviews-and-ugc | Review timing, sentiment into scores, quality pings | Social proof and supplier quality |
| 36 books-and-tax | Mileage prompts, tax export, true P&L labelled not-the-gate | Brain reads the books; Plaid stays off |
| 37 cashflow-forecast | Runway, parcel affordability, "can we afford it" | Spend caps need a forecast |
| 38 crew-bots-and-mobile | Real departments, phone-first approvals, away mode | You run this from your phone |
| 39 brain-evals | Golden cases, decision-quality score, pre-flight for new act types | Safe expansion of autonomy |
| 40 brain-end-game | Final reconciliation, 30-day window, written sign-off "Brain complete" | The real finish line |

**Build order (profit first):** 05, 06, 09, then 25 (trust the number), 13 and 07 in parallel, 26, 10, 27, 14/15/16 (one at a time), 30, 17, 18, 11, 12, 31, 32, 34, 35, 33, 28, 29, 36, 37, 38, 39, 19, 20. Pods 21-23 wait on money. 24 then 40 last.

**Gate cells are floors, not ceilings.** The authors tightened several: apply, deploy, cron, live smoke and any push to main are gated in every plan, even where the plan map says "none" (13, 32, 36, 37).

## Phase counts

05: 11, 06: 13, 07: 12, 08: 10, 09: 13, 10: 14, 11: 13, 12: 13, 13: 10, 14: 13, 15: 12, 16: 13, 17: 12, 18: 9, 19: 13, 20: 13, 21: 14, 22: 12, 23: 11, 24: 11, 25: 16, 26: 16, 27: 16, 28: 16, 29: 16, 30: 16, 31: 16, 32: 16, 33: 14, 34: 14, 35: 15, 36: 15, 37: 15, 38: 15, 39: 14, 40: 14. **Total 486 phases across 36 plans.**
## How to start the next plan

1. Finish 04 (phase 7 smoke) and 03 (first 7 AM run).
2. Tell Auto "promote brain/05". Auto sets the plan Active and flips its README to `**Auto-chain:** on`, then runs `next.ps1 -Send`.
3. Smojo chains the ungated phases. Auto runs the gated ones with your go.
4. Only one plan should be on auto-chain at a time unless the "safe side by side" list above allows two.