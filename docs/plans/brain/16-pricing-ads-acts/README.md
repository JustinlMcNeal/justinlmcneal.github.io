# KK Brain — pricing and ads acts

**Goal:** Propose price, ad-rate, and Best Offer changes inside a profit floor, confirm each one, and allow bounded automatic price changes only after Justin's trust milestone.

**Done when:** One live act on one listing (price, ad rate, or Best Offer) is confirmed, verified, and undone, with a decision row and an experiment. A negative-profit sale is refused. Bounded auto stays off. No listing is ended. Every earlier PHASES row is Done.

**Status:** Not started

**Auto-chain:** off
**Gated phases:** 11, 12
**Auto-run-gated:** off

Phase 12 writes price, ads, or Best Offer on one live listing. Standing go does not cover that write.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · [`../ENDGAME.md`](../ENDGAME.md) · [`../01-foundation/FISCAL.md`](../01-foundation/FISCAL.md) · [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · [`../14-listing-acts/`](../14-listing-acts/) · [`../09-trust-and-seatbelts/`](../09-trust-and-seatbelts/) · [`../07-learning-loop/`](../07-learning-loop/)

## Why

Ads and price move profit directly. The shop can already set an ad bid and an offer price. This plan puts a floor under those writes, asks every time until the milestone, and keeps undo.

## Not this plan

- Ending a listing (`withdraw`, `delete_item`, `delete_offer`).
- Title or description edits (plan 14). Do not break those modes.
- Bundle creates (plan 15).
- Changing `normalizeBidPct`. Its minimum is 2%. Zero percent is `remove_listing_ad`, not a 0 bid.
- A new edge function, or a cron that reprices overnight.
- Scraping competitors. Ban risk stays first. "Compete context" means bundle and margin context from our own orders, not an eBay page scrape.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans 07, 09, and 14 Done. Decision log from plan 05. |
| Floor | Soft ~$2 profit per sale after landed CPI, fees, ads, and outbound shipping, with bundle context: do not force $2 if the 2-pack clears and the single would never sell. Never allow a negative-profit sale. |
| Price path | `ebay-manage-listing` action `update_offer` with `priceCents`. No preview flag. Sale-price lock errors already exist in that file. Preview must not call `update_offer`. |
| Ads path | `ebay-manage-ads` actions `set_listing_ad` and `remove_listing_ad`. `normalizeBidPct` clamps to 2.0–100.0, so 0% means remove the ad. |
| Ads read | `get_listing_ad` and `sync_listing_ad` write `products` ad fields. Preview must not call them. Read the stored rate (phase 1 names the column; the function writes `ebay_ad_rate_pct`). |
| Best Offer | `update_offer` `bestOfferTerms` (`bestOfferEnabled`, `autoAcceptPrice`, `autoDeclinePrice`). Auto-accept must sit on or above the floor. |
| Confirm | Every price, ad, and offer change is propose, then confirm. One lever per SKU. Experiment days come only from plan 07 `windowFor` (`price`, `ads`, or `ship_offer`). |
| Bounded auto | Code only, default off. It may run only after 20 confirmed `ebay_price` acts with none reverted, and only if plan 09's settings flag for that auto path is on. If 09 has no such flag, auto stays refused. Do not add columns to `brain_settings`. |
| Seatbelts | Kill switch and per-act flags from plan 09, fail closed. Also stop when today's absolute price movement would pass $25 or today's changed listings would pass 5 (shrug defaults). |
| Undo | Price, ad, and Best Offer each restore the previous value. Ad undo recreates the previous bid (minimum 2%) or removes the ad if it was off. |
| Audit | Decision row and `brain_act_log` row on every act. |
| Usage | Deterministic floor math is **light**. No new cron. No model reprice. |
| Function cap | Extend `brain-safe-act`. Do not add a function. |

## Constraints

- `brain_settings`, `brain_experiments`, and `brainLog.ts` were not in the tree on 2026-12-05. Wiring phases stop Blocked if they are still missing. They do not create plan 09's table.
- Plan 14 adds `before_text`, `after_text`, and `lever` on `brain_act_log`. This plan adds numeric snapshot columns with `IF NOT EXISTS` so a price is not parsed out of a title.
- First live act matches plan 04 phase 7: one listing, both directions, then stop.
- Do-not-list SKUs are refused, fail closed.
- Backorder SKUs are not marketplace-priced. Phase 1 records the flag if it finds one. Do not invent it.
- Do not edit `brainPulseSensors.ts`, `brain-ebay-pulse`, `ebay-manage-ads`, or `ebay-manage-listing`.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| What is the trust milestone for bounded auto-price? | First 20 confirmed price acts with no revert. Auto still stays off until the settings flag is on. |
| Max dollars moved per day, and max listings changed per day? | $25 absolute price delta per day, and 5 listings per day. |
| May auto also change ads or Best Offer? | No. Auto is price only. Ads and offers stay confirm-each. |

## Shared files

Touches `supabase/functions/brain-safe-act/index.ts` (phases 6, 7, and 8, solo) and `js/shared/adminNav.js` (phase 9, solo). Calls `ebay-manage-ads` and `ebay-manage-listing` and does not edit them. Does not edit the pulse files. Do not run beside plan 15. Run only after plan 14 is Done.

## Parallel chats

```text
OK:   after phase 2, phase 3 (SQL) beside phase 4 (floor math)
NOT:  phases 6-9 beside anything; this plan beside 14 or 15
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** as written. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- Proof is Node 24: `node scripts/brain/16-pricing-ads-acts-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Pure modules have zero `Deno`, zero `https://` imports, and zero `node:` imports. No `node:` import anywhere under `supabase/functions/`. An edge file that already imports Deno is proved by a self-test that reads the source, checks the new branch, and rejects `node:` imports. It does not import that edge file.
- SQL apply is `node scripts/supabase/brain-exec-sql.mjs --file ...`. Never `supabase db push`. RLS audit must print `RLS_AUDIT_PASSED`. Rollback self-tests pass `--expect-error <exception_token>`.
- Deploy is `supabase functions deploy <fn> --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`. Never `supabase functions download` in the repo root.
- `insertDecision` only with status `proposed` or `approved`. Later statuses use the plan 05 transition helper: `approved` to `acted`, `approved` to `inconclusive`, `acted` to `reverted`. No self-transition. Experiment outcome `keep` leaves an acted decision acted. `revert` transitions only when undo runs. `inconclusive` transitions a decision only from `approved` when the act never applied. Do not DELETE `brain_decisions`.
- Every new `brain_notifications` row stamps `decision_id` and an idempotent `dedupe_key`. No bell with a null `decision_id`. New themes are added to `PulseItem["theme"]` and `THEME_LEVERS` in `brainPulseUtils.ts`. If this plan does not edit `js/shared/adminNav.js`, do not edit `BELL_THEME_PAGES` (plan 10 owns it).
- Smoke rows set `payload.is_test` true. Score, profit, and cover queries skip them.
- Fail closed unless `ebay_do_not_list === false`. Never auto-end a listing.
- Solo locks: `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `amazonAuthUtils.ts`, and `js/shared/adminNav.js`. Do not edit one of those beside another plan that touches it. Serialize pulse edits and pulse deploys with any neighbor that touches pulse. Keep modes `preview`, `send`, and `store`. Branch a special mode before `runAllSensors` when that mode must not scan.
- A scan, dry run, or preview that finds nothing writes zero rows.
- Reserved migration prefix `20270203`. Phase 1 confirms no file already uses it. A second file in this plan uses a letter suffix. Do not take another plan's prefix.
- Floor profit uses settled finance only: `finance_status` in (`complete`, `estimated_no_ad_fee`). Single-SKU means `COUNT(DISTINCT product_code) = 1`. Exclude unmapped lines (`line_items_raw.product_id IS NULL`) via the `orders_raw` session bridge. Do not treat those as zero-profit sales.
- canonicalLever maps price to `price`, ad rate to `ads`, Best Offer to `ship_offer`. Days come only from `windowFor`. Do not hardcode 14 or 21.
- Fail closed unless `ebay_do_not_list === false`. Bounded auto stays off. Do not add columns to `brain_settings`.
- Theme `price_draft` goes on `PulseItem["theme"]` and `THEME_LEVERS`. 0% ads means `remove_listing_ad`, not a 0 bid. Reserved migration prefix `20270203` if this plan adds snapshot columns.

## How to execute

1. Leave **Auto-chain:** off until promote. Promote (phase 1, once Depends are Done) sets Status Active and **Auto-chain:** on, and leaves **Auto-run-gated** as written here.
2. After promote, one command: tell Smojo `complete plan brain/pricing-ads-acts`. Smojo runs each eligible phase as its own job until the plan is Done or a phase is Blocked.
3. Every phase marks itself with `scripts/kk-crew-dispatch/mark-phase.ps1` (the Chain line). Do not chain with only `next.ps1 -Send`.
4. **Auto-run-gated:** off. Smojo stops at each gated phase and waits for owner go in that chat. Standing go does not cover it. After the go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`.
5. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off on this README, and Status Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It does not flip Auto-run-gated.

## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#16-pricing-ads-acts](../INSPIRATION.md#16-pricing-ads-acts). Sources: [../inspiration/](../inspiration/).
