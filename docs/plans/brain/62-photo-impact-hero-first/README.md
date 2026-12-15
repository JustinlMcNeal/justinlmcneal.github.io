# KK Brain — photo impact / hero-first

**Goal:** Make plan 51’s nightly `image_auto` choose listings and edits for click impact: pick by low CTR, thin gallery, and visibility “photo” causes; try hero reorder and unused real coverage before polish; keep brighten last and stop locking a listing for 14 days after a brighten-only trial.

**Done when:** Pick ranking prefers low click-through (with impression floor), thin galleries, and plan 61 photo-cause hints over bare eBay score; `chooseEdit` order is reorder → crop → brighten (then append one unused real photo when the live set is thin); brighten-only keep/inconclusive does not set a 14-day champion rest; hero reorder and coverage still use the normal image window and rest; real-photo-only, frozen coins, DO-NOT-LIST and backorder rules unchanged; selftests exit 0; gated deploy smoke proves one dry pick order and one restored test write; runbook updated; every PHASES row Done.

**Status:** Done (2026-12-15)

**Auto-chain:** off

**Gated phases:** 5 (apply if any, deploy, smoke), 6 (runbook sync, scoped push + close)

**Auto-run-gated:** off

**Depends:** Plans 51, 44, 45, 61 Done. Reuses `image_auto` / `listing_photo_optimize` — no new Edge function.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · photo optimizer [`../51-listing-photo-optimizer/`](../51-listing-photo-optimizer/) · traffic [`../44-traffic-impressions/`](../44-traffic-impressions/) · visibility [`../61-ebay-visibility-triage/`](../61-ebay-visibility-triage/) · experiment review [`../45-experiment-review/`](../45-experiment-review/) · ops [`../../../ops/listing-photo-optimizer.md`](../../../ops/listing-photo-optimizer.md) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Why (follow-on to 51)

Plan 51 ships real-photo polish and works, but the nightly path still:

| Gap | Today (51) | This plan |
|---|---|---|
| Who gets picked | Lowest eBay score, then trailing profit | Low CTR (impressions→views) with an impression floor, then thin gallery, then plan 61 photo-cause / low score |
| Edit order | Brighten main → crop → promote photo 2 | Reorder (hero) → crop → brighten last |
| Thin gallery | Rarely adds unused reals | One append of an unused real from the same product pool when live count is below the thin bar |
| Rest after polish | Every keep/inconclusive rests the champion 14 days | Brighten-only does not rest; reorder and coverage still rest |

CTR and coverage move search-result clicks more than exposure polish. AI generation, 1688 scrape-to-hero, and site-only photo optimize stay out of scope.

## Not this plan

- Image generation, inpainting, background swap, or any spend on image tools
- Scraping 1688 / supplier sites for new photos
- Title, price, ads, category or item-specifics writes (49 / 54 / 61)
- Turning on `image_optimize_site` or Amazon photo optimize
- A new Brain tab or Tools section (read picks via existing pulse / Activity)
- Changing plan 45 settled-profit judge for hero or coverage trials
- Raising the nightly write cap above 3 without a README lock change

## Locked decisions

| Topic | Decision | Date |
|---|---|---|
| Surface | Extend `_shared/listingPhotoOptimizeCore.ts` + `listingPhotoOptimize.ts` (+ selftest + ops runbook). Host stays `brain-ebay-pulse` mode `listing_photo_optimize` → `brain-safe-act` `image_auto`. | 2026-12-15 |
| Real photos | Same hard rule as 51: every pixel from a real item photo of that SKU; allowed ops unchanged; no generator. | 2026-12-15 |
| Pick rank | Eligible eBay rows only (51 gates). Sort: lowest CTR among rows with impressions ≥ floor (default 100 in 30d traffic), then fewest live photos, then open plan 61 `photo` cause if present, then lowest eBay score, then SKU. Rows under the impression floor sort after measured CTR rows (still eligible). Cap remains 3/night. | 2026-12-15 |
| CTR source | Plan 44 / visibility traffic already in DB (`brain_ebay_listing_traffic` or `v_brain_visibility_triage`). No scrape. Missing traffic → treat as unmeasured (not zero CTR). | 2026-12-15 |
| Edit order | `chooseEdit`: (1) reorder promoting photo 2→1 when ≥2 live URLs and untried, (2) safe border crop on main, (3) brighten main, (4) if live count &lt; thin bar (default 4) and an unused real exists in the product pool / `brain_image_originals`, one append as the primary change for that run. Skip lost fingerprints. | 2026-12-15 |
| Append | Append is one primary change (not combined with reorder/crop/brighten in the same write). Provenance must be in the real pool and not already in the live set. | 2026-12-15 |
| Brighten rest | For primary edit `brighten` only: on keep or inconclusive, do **not** set `next_challenge_at` to now+14d (leave challengable). On revert/early_harm still record lost fingerprint. Reorder, crop and append keep today’s rest + `windowFor('image')` (7–10d). | 2026-12-15 |
| Schema | Prefer zero migration. If a pure ranking view helps smoke (`v_brain_photo_impact_queue`), use free prefix `20270249*` (security_invoker, revoke PUBLIC/anon, GRANT admin/service_role). No new champions table. | 2026-12-15 |
| Frozen / DNL | Same exclusions as 51. Never touch KK-0067, KK-0069, Lucky Set, do-not-list, backorder/hack-order. | 2026-12-15 |
| Parallel | Up to 3 chats when Parallel allows; shared photo modules and pulse/safe-act are `solo`. | 2026-12-15 |

## Parallel chats

```text
OK:   Same Parallel letter, Depends met, different primary files (up to 3 chats)
NOT:  solo + anything; shared-file edits; fourth chat; chaining phases
```

## How to execute

1. Owner promotes: set Status Active, Auto-chain on, Auto-run-gated on (gated 5–6 need explicit go or Auto-run-gated).
2. Slug: `Do KK brain/photo-impact-hero-first phase N` — one phase per job.
3. Mark Done only when Exit is true; then stop.
4. Close phase marks plan README + top index + domain index (+ roadmap) Done.

## Phase 1 findings

**2026-12-15. Read-only sample** (SELECT via `brain-exec-sql --query`; nothing applied). The traffic is the sum of `brain_ebay_listing_traffic` over the last 30 days (latest metric_date is 2026-12-14; 47 SKUs covered). Live photos are counted the way `currentUrlsFromDb` does it: catalog, primary and hover images plus active gallery images. The photo cause is `v_brain_visibility_triage.issue_flags.low_image_count`.

**Gate funnel:** 47 eBay listings are active. All 47 pass do-not-list. 44 are not frozen coins and 44 are not backorder. Only 22 are left once variation groups are excluded, and 21 of those have stock. No champion is resting. Of those 21, 18 have an open non-test experiment on some lever (price 11 proposed / 3 active, title 6, image 3, bundle 3, ads 2, multi_buy 2). That leaves **3 SKUs `image_auto` could pick tonight** (KK-1053, KK-0032, KK-0020). The table below ranks all 21 in-stock gated SKUs (the open-experiment gate is shown, not applied) so the rank change is visible.

| New | Old | SKU | Open exp | Impr | Views | CTR % | Live | Unused | Cause |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 | KK-0039 | image | 371 | 0 | 0.00 | 2 | 0 | Y |
| 2 | 4 | KK-0071 | title | 124 | 0 | 0.00 | 3 | 0 | |
| 3 | 5 | KK-0073 | title | 158 | 0 | 0.00 | 3 | 0 | |
| 4 | 17 | KK-0013 | ads | 536 | 2 | 0.37 | 12 | 0 | |
| 5 | 3 | KK-0008 | image | 204 | 1 | 0.49 | 8 | 0 | |
| 6 | 2 | KK_0066 | price | 634 | 4 | 0.63 | 8 | 0 | |
| 7 | 20 | KK_0064 | price | 558 | 6 | 1.08 | 4 | 0 | Y |
| 8 | 21 | KK-0017B | price | 325 | 5 | 1.54 | 10 | 0 | |
| 9 | 6 | KK-1013 | price | 2 | 0 | — | 3 | 0 | Y |
| 10 | 18 | KK-0015 | price | 0 | 0 | — | 3 | 0 | Y |
| 11 | 7 | KK-1052 | title | 0 | 0 | — | 4 | 0 | Y |
| 12 | 19 | KK-1053 | — | 0 | 0 | — | 4 | 0 | |
| 13 | 8 | KK-0046 | title | 0 | 1 | — | 5 | 0 | Y |
| 14–21 | — | KK-0009, 0019, 0032, 0028, 0099, 0031, 0020, 0029 | mixed | ≤33 | ≤2 | — | 6–19 | 0 | |

- **Thin (<4 live):** 5 of 21: KK-0039, KK-0071, KK-0073, KK-1013, KK-0015. None of the 3 SKUs pickable tonight is thin.
- **Unused real photos in the pool:** 0 of 21. No inactive gallery rows exist, and `brain_image_originals` has only 4 rows (source `listing`), all already in the live set. So phase 2/3's thin append has nothing to add today. It must fail soft ("no unused real") and must never generate.
- **Rank shift:** the new rank moves measured low-CTR SKUs up (KK-0013 17→4, KK_0064 20→7, KK-0017B 21→8). Under the old score-only rank, SKUs with a null score drop to the bottom. 7 of 21 have at least 100 impressions in 30 days.
- **Durable view:** **not needed.** The candidate set is about 21 rows. Pick can load 30d traffic (one grouped read) and the triage photo flag in TS cheaply, so phase 3 should skip `20270249_v_brain_photo_impact_queue.sql` and document "no migration". Revisit only if the pool or traffic logic grows.
- **Phase 3 (2026-12-15):** no migration. `20270249_v_brain_photo_impact_queue.sql` was not created; pick loads 30d traffic and the triage `low_image_count` flag in TS (fail soft), write passes the real pool (originals + site gallery) to the thin append, settle passes `edit_type` so brighten-only is not rested.
- **Data gaps:**
  1. **Scores:** `brain_sku_scores` has no score for KK_0064 or KK-0017B, which explains why underscore and B-suffix codes rank last.
  2. **Trailing profit:** pick passes `trailing_profit_per_unit: null`, so the old tiebreak is effectively SKU.
  3. **Photo-count mismatch:** the triage `low_image_count` flag disagrees with the DB live count (KK_0064 = 4, KK-1052 = 4, KK-0046 = 5 are flagged, yet KK-0071/0073 with 3 are not), so treat cause as a secondary key only.
  4. **DB counts only:** live counts come from the DB, not from eBay's actual picture set.
  5. **Open experiments:** the open-experiment gate excludes 18 of 21 SKUs, and this throttles the plan more than the rank does.

## Owner go

- **Owner go (phase 5):** Justin approved 2026-12-15 2:29 PM ET ("Go plan 62"): one live `is_test` eBay photo write and restore, plus deploy and dry pick. Phase 6 scoped push + close included.
