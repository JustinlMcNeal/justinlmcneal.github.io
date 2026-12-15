# KK Brain — photo impact / hero-first

**Goal:** Make plan 51’s nightly `image_auto` choose listings and edits for click impact: pick by low CTR, thin gallery, and visibility “photo” causes; try hero reorder and unused real coverage before polish; keep brighten last and stop locking a listing for 14 days after a brighten-only trial.

**Done when:** Pick ranking prefers low click-through (with impression floor), thin galleries, and plan 61 photo-cause hints over bare eBay score; `chooseEdit` order is reorder → crop → brighten (then append one unused real photo when the live set is thin); brighten-only keep/inconclusive does not set a 14-day champion rest; hero reorder and coverage still use the normal image window and rest; real-photo-only, frozen coins, DO-NOT-LIST and backorder rules unchanged; selftests exit 0; gated deploy smoke proves one dry pick order and one restored test write; runbook updated; every PHASES row Done.

**Status:** Active

**Auto-chain:** on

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
